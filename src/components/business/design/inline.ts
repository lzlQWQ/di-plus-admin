import { computed, inject, nextTick, onScopeDispose, provide, ref, watch, type InjectionKey } from 'vue';
import { message } from 'ant-design-vue';
import { getRequest, putRequest } from '/@/lib/axios';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import { canCreateRecord, extensionOnly, modules, type Module } from './modules';
import { changedValues, fieldIssue, provideDesign, reconcileDraft, type Values } from './page-design';

interface Detail {
  id: string;
  version: number;
  extensions?: Values;
}
interface Entry extends Detail {
  editable: boolean;
}
const inlineKey: InjectionKey<ReturnType<typeof useInlineFields>> = Symbol('inline-record');
export const useInlineRecord = () => inject(inlineKey)!;

export function useInlineFields(resource: Module) {
  const design = provideDesign(resource, true);
  const { schema, fields, creating, values, initial, shown, layoutStale } = design;
  const fromDetail = extensionOnly(resource);
  const canWrite = ref(false);
  const user = useUserStore();
  const base = '/admin/pageFields/' + resource;
  const ready = ref(false);
  const retaining = ref(false);
  const problem = ref('');
  const reviewDraft = ref(false);
  const invalid = ref('');
  const record = ref<Entry>();
  const recordId = ref<string>();
  const section = ref<HTMLElement>();
  // 设置重读期间隐藏旧字段，脏状态仍按上一次已核准的布局判断，避免关闭时遗漏未保存输入。
  const baselineFields = computed(() => fields.value.filter(({ field }) => (!fromDetail || field.active) &&
    (layoutStale.value ? !schema.value?.appearance.formHidden.includes(field.code) : shown(field.code))));
  const visible = computed(() => layoutStale.value ? [] : baselineFields.value);
  const patch = fromDetail ? computed(() => changedValues(baselineFields.value, values.value, initial.value, creating.value)) : design.patch;
  const allowed = computed(() => {
    if (fromDetail) return design.access.value.query && canWrite.value;
    return creating.value ? canCreateRecord(resource, user) : record.value?.editable === true;
  });
  const writable = computed(
    () =>
      ready.value &&
      !layoutStale.value &&
      !problem.value &&
      modules[resource].source === resource &&
      allowed.value &&
      visible.value.some((f) => (creating.value ? f.create : f.edit))
  );
  const dirty = computed(() => (writable.value || !!problem.value || layoutStale.value) && Object.keys(patch.value).length > 0);
  let seq = 0;
  let active: { id?: string; version?: number; copy: boolean; detail?: Detail; editable?: boolean } | undefined;
  function discardLoad() {
    seq++;
    active = undefined;
  }
  onScopeDispose(discardLoad);

  async function readEntry(key: string) {
    const response = (await getRequest(base + '/page', { ids: key, size: 1 })) as unknown as { data: { rows: Entry[] } };
    return response.data.rows[0];
  }
  // 仅预读已授权列表中的一条记录。主单返回前不回填、不改变当前编辑状态、不登记详情通知。
  function prepareDetail(id: string, version: number) {
    const layout = schema.value;
    if (layoutStale.value || fromDetail || modules[resource].source !== resource || !design.access.value.query || !layout || !fields.value.length ||
      !id || !Number.isSafeInteger(version) || version < 0) return;
    const session = captureSession();
    const token = seq;
    const revision = layout.revision;
    // 主单读取被取消或失败时可能永远不会消费本请求，预先接住失败，再交给正常加载逻辑处理。
    const pending = readEntry(id).then((row) => ({ row }), (error: unknown) => ({ error }));
    return async (detail: Pick<Detail, 'id' | 'version'>) => {
      if (token !== seq || !isCurrentSession(session) || !design.access.value.query ||
        detail.id !== id || !Number.isSafeInteger(detail.version) || detail.version < 0) return false;
      if (detail.version !== version || schema.value !== layout || layout.revision !== revision) {
        await load(id, detail.version);
      } else {
        await loadWith(async () => {
          const result = await pending;
          if ('error' in result) throw result.error;
          return result.row;
        }, id, version);
      }
      return token + 1 === seq && isCurrentSession(session) && design.access.value.query;
    };
  }
  // 往来单位的子表独立保存。新版本与字段逐一核对通过后再换基线，读取失败不得清空当前输入。
  async function refreshVersion(id: string, before: number, version: number, current: () => boolean) {
    const target = active;
    if (!Number.isSafeInteger(version) || version < before) return false;
    if (layoutStale.value || fromDetail || !target || target.copy || target.id !== id || target.version !== before || !ready.value || problem.value || !current()) return false;
    if (before === version) return true;
    if (fields.value.length) {
      const session = captureSession();
      const revision = schema.value?.revision;
      const row = await readEntry(id);
      if (target !== active || target.version !== before || !current() || !isCurrentSession(session)) return false;
      if (layoutStale.value || !ready.value || problem.value || schema.value?.revision !== revision) return false;
      if (!row || row.id !== id || row.version !== version) return false;
      const latest = row.extensions ?? {};
      const changes = patch.value;
      for (const [key, value] of Object.entries(changes)) {
        if (!writable.value || !row.editable || !visible.value.some((f) => f.field.code === key && f.edit)) return false;
        const persisted = JSON.stringify(latest[key] ?? []);
        if (persisted !== JSON.stringify(initial.value[key] ?? []) && persisted !== JSON.stringify(value)) return false;
      }
      record.value = row;
      initial.value = latest;
      values.value = { ...latest, ...changes };
    }
    target.version = version;
    return true;
  }
  // 独立业务只复用字段定义，详情、状态及操作权由原单提供。
  // 当前表单保存成功后的原位回读可保留设计状态，不重复登记打开详情事件。
  function load(id?: unknown, version?: unknown, copy = false, detail?: Detail, editable?: boolean, keepDesigner = false) {
    return loadWith(readEntry, id, version, copy, detail, editable, keepDesigner);
  }
  async function loadWith(read: typeof readEntry, id?: unknown, version?: unknown, copy = false, detail?: Detail, editable?: boolean, keepDesigner = false) {
    const token = ++seq;
    const session = captureSession();
    const key = id == null ? undefined : typeof id === 'string' ? id : String(id);
    active = { id: key, version: version == null ? undefined : Number(version), copy, detail, editable };
    retaining.value = keepDesigner;
    canWrite.value = false;
    ready.value = false;
    problem.value = '';
    reviewDraft.value = false;
    invalid.value = '';
    record.value = undefined;
    recordId.value = undefined;
    design.reset({}, copy || !key, keepDesigner);
    try {
      // 字段定义首次到达时由本次打开继续加载。库存台账等来源的查询权限由设计组件统一判断。
      if ((!schema.value || layoutStale.value) && user.permissionsReady) await design.refresh();
      if (token !== seq || !isCurrentSession(session)) return;
      if (layoutStale.value) return;
      if (fromDetail) {
        if (!design.access.value.query || !schema.value) {
          problem.value = '未取得动态字段权限或设置，请重新打开详情';
          return;
        }
        if ((id != null || detail || copy) && (!key || !detail || detail.id !== key || detail.version == null || detail.version !== active.version)) {
          problem.value = '业务详情已变化或不可访问，请重新打开详情';
          return;
        }
        canWrite.value = editable ?? ((!key || copy) && canCreateRecord(resource, user));
      }
      if (key && (fromDetail || fields.value.length)) {
        let row: Entry | undefined;
        if (fromDetail && detail) {
          const extensions: Values = {};
          for (const { field } of visible.value) {
            const value = detail.extensions?.[field.code];
            if (value) extensions[field.code] = [...value];
          }
          row = { id: key, version: detail.version, editable: canWrite.value, extensions };
        } else if (!fromDetail) {
          row = await read(key);
          if (token !== seq || !isCurrentSession(session) || layoutStale.value) return;
        }
        if (!row) {
          problem.value = '未查到该记录的动态字段，请刷新列表并核对查看权限';
          return;
        }
        if (row.id !== key) {
          problem.value = '动态字段与当前记录不符，请刷新列表后重新打开详情';
          return;
        }
        if (active.version != null && (row.version == null || Number(row.version) !== active.version)) {
          problem.value = '扩展资料已变化，详情与动态字段的版本不一致，请刷新列表后重新打开详情';
          return;
        }
        if (copy) {
          // 仅复制可见且有新增权限的字段，不把来源记录作为编辑目标。
          const source = row.extensions;
          const extensions = Object.fromEntries(visible.value.filter((f) => f.create)
            .map(({ field }) => [field.code, source?.[field.code] ?? []]));
          design.reset({ id: key, extensions }, true, keepDesigner);
        } else {
          record.value = row;
          design.reset(row, false, keepDesigner);
        }
      }
      if (copy) design.markCopy();
      else recordId.value = key;
      ready.value = true;
      if (key && !copy && !keepDesigner) design.opened(key);
    } catch {
      if (token === seq && isCurrentSession(session)) problem.value = '动态字段加载失败，请重新打开详情';
    }
  }
  // 首次取得定义前撤权时，schema 前后都可能为空。同步监听与 provideDesign 相同的授权来源。
  watch([schema, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap], ([now], [old]) => {
    if (!now) {
      seq++;
      ready.value = false;
      reviewDraft.value = false;
      record.value = undefined;
      if (active) {
        active = undefined;
        recordId.value = undefined;
        problem.value = '权限已变化，请重新打开业务详情';
      }
    } else if (active && old && now.revision !== old.revision) {
      // 按旧字段权检查草稿。新布局中已隐藏的动态字段不应被当成无改动而覆盖。
      const previous = old.fields.filter(f => !f.field.anchor?.startsWith('rows.'));
      const draft = reconcileDraft(previous, visible.value, values.value, initial.value, creating.value, allowed.value);
      if (ready.value && (draft.count || draft.discarded)) {
        initial.value = draft.initial;
        values.value = draft.values;
        if (draft.discarded) message.warning('已移除隐藏、失权或类型变化的字段修改');
        reviewDraft.value = draft.count > 0;
        problem.value = reviewDraft.value ? '页面设置已变化，仍可填写的修改已保留。请核对后继续编辑。' : '';
      } else void loadWith(readEntry, active.id, active.version, active.copy, active.detail, active.editable, true);
    }
  });
  // 仅解除本次布局变更提示。主记录版本、原值、写权限及必填校验仍在保存时重新核对。
  function resumeDraft() {
    if (!reviewDraft.value || !active || !ready.value || !allowed.value || layoutStale.value || !design.access.value.query) return;
    reviewDraft.value = false;
    problem.value = '';
  }
  function detailIssue() {
    if (!ready.value || problem.value || !design.access.value.query || (!writable.value && Object.keys(patch.value).length)) {
      return problem.value || '动态字段状态已变化，请重新打开业务详情';
    }
  }
  function validate() {
    if (layoutStale.value) {
      message.warning('请先重新读取页面设置再保存');
      return false;
    }
    if (!ready.value || problem.value) {
      message.warning(problem.value || '请等待动态字段加载完成');
      return false;
    }
    const issue = fromDetail && detailIssue();
    if (issue) {
      message.warning(issue);
      return false;
    }
    const missing = writable.value && fieldIssue(visible.value, values.value, initial.value, creating.value);
    invalid.value = missing ? missing.field.code : '';
    if (!missing) return true;
    message.warning(missing.message);
    void nextTick(() => {
      const el = section.value?.querySelector<HTMLElement>('[data-invalid="true"]');
      el?.scrollIntoView({ block: 'center' });
      el?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    });
    return false;
  }
  function attach<T>(body: T) {
    if (layoutStale.value) throw new Error('请先重新读取页面设置再保存');
    if (reviewDraft.value) throw new Error(problem.value);
    if (fromDetail) {
      const issue = detailIssue();
      if (issue) throw new Error(issue);
      // 即使调用方用原详情构造请求，也不能回传未授权、只读或未修改的值。
      const payload = { ...body } as T & { extensions?: Values };
      delete payload.extensions;
      return dirty.value ? { ...payload, extensions: patch.value } : payload;
    }
    return dirty.value ? { ...body, extensions: patch.value } : body;
  }
  async function saveOnly() {
    if (fromDetail) {
      message.warning('请在原业务详情中一并保存动态字段');
      throw new Error('请在原业务详情中一并保存动态字段');
    }
    if (!dirty.value || !record.value || !validate()) throw new Error('动态字段状态已变化，请刷新后重试');
    const { id, version } = record.value;
    await putRequest(base + '/values', { id, version, revision: schema.value?.revision, values: patch.value });
  }
  const extra = {
    design,
    recordId,
    patch,
    reset: () => design.reset(record.value ?? {}, !record.value),
    visible,
    ready,
    retaining,
    reviewDraft,
    resumeDraft,
    problem,
    invalid,
    section,
    writable,
    dirty,
    load,
    prepareDetail,
    discardLoad,
    refreshVersion,
    validate,
    attach,
    saveOnly,
  };
  provide(inlineKey, extra);
  return extra;
}
