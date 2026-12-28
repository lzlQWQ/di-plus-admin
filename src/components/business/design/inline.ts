import { computed, inject, nextTick, provide, ref, watch, type InjectionKey } from 'vue';
import { message } from 'ant-design-vue';
import { getRequest, putRequest } from '/@/lib/axios';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import { modules, type Module } from './modules';
import { fieldIssue, provideDesign, type Values } from './page-design';

interface Entry {
  id: string;
  version: number;
  editable: boolean;
  extensions?: Values;
}
const inlineKey: InjectionKey<ReturnType<typeof useInlineFields>> = Symbol('inline-record');
export const useInlineRecord = () => inject(inlineKey)!;

export function useInlineFields(resource: Module) {
  const design = provideDesign(resource, true);
  const { schema, fields, creating, patch, values, initial, shown } = design;
  const user = useUserStore();
  const base = '/admin/pageFields/' + resource;
  const ready = ref(false);
  const problem = ref('');
  const invalid = ref('');
  const record = ref<Entry>();
  const recordId = ref<string>();
  const section = ref<HTMLElement>();
  const visible = computed(() => fields.value.filter(({ field }) => shown(field.code)));
  const writable = computed(
    () =>
      ready.value &&
      !problem.value &&
      modules[resource].source === resource &&
      (creating.value
        ? resource === 'productItemRoute'
          ? user.hasPermission(modules[resource].permission + ':save')
          : ['add', 'create'].some((action) => user.hasPermission(modules[resource].permission + ':' + action))
        : record.value?.editable === true) &&
      visible.value.some((f) => (creating.value ? f.create : f.edit))
  );
  const dirty = computed(() => (writable.value || !!problem.value) && Object.keys(patch.value).length > 0);
  let seq = 0;
  let active: { id?: string; version?: number; copy: boolean } | undefined;

  async function load(id?: unknown, version?: unknown, copy = false) {
    const token = ++seq;
    const session = captureSession();
    const key = id == null ? undefined : String(id);
    active = { id: key, version: version == null ? undefined : Number(version), copy };
    ready.value = false;
    problem.value = '';
    invalid.value = '';
    record.value = undefined;
    recordId.value = undefined;
    design.reset({}, copy || !key);
    try {
      if (!schema.value && user.permissionsReady && user.hasPermission(modules[resource].permission + ':query')) await design.refresh();
      if (token !== seq || !isCurrentSession(session)) return;
      if (key && fields.value.length) {
        const response = (await getRequest(base + '/page', { ids: key, size: 1 })) as unknown as { data: { rows: Entry[] } };
        if (token !== seq || !isCurrentSession(session)) return;
        const row = response.data.rows[0];
        if (!row || String(row.id) !== key || (active.version != null && Number(row.version) !== active.version)) {
          problem.value = '扩展资料已变化或不可访问，请重新打开详情';
          return;
        }
        if (copy) {
          // 仅复制可见且有新增权限的字段，不把来源记录作为编辑目标。
          const extensions = Object.fromEntries(visible.value.filter((f) => f.create)
            .map(({ field }) => [field.code, row.extensions?.[field.code] ?? []]));
          design.reset({ id: key, extensions }, true);
        } else {
          record.value = row;
          design.reset(row, false);
        }
      }
      if (copy) design.markCopy();
      else recordId.value = key;
      ready.value = true;
      if (key && !copy) design.opened(key);
    } catch {
      if (token === seq && isCurrentSession(session)) problem.value = '动态字段加载失败，请重新打开详情';
    }
  }
  watch(schema, (now, old) => {
    if (!now) {
      seq++;
      ready.value = false;
      record.value = undefined;
    } else if (active && (old || (!ready.value && seq > 1)) && now.revision !== old?.revision) {
      if (ready.value && Object.keys(patch.value).length) {
        problem.value = '页面设置已变化，请重新打开详情后再编辑';
      } else void load(active.id, active.version, active.copy);
    }
  });
  function validate() {
    if (!ready.value || problem.value) {
      message.warning(problem.value || '请等待动态字段加载完成');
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
    return dirty.value ? { ...body, extensions: patch.value } : body;
  }
  async function saveOnly() {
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
    problem,
    invalid,
    section,
    writable,
    dirty,
    load,
    validate,
    attach,
    saveOnly,
  };
  provide(inlineKey, extra);
  return extra;
}
