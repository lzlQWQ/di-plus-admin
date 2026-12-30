import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { message } from 'ant-design-vue';
import { dictApi } from '/@/api/support/dict-api';
import { Loading } from '/@/components/framework/loading';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, getSessionGeneration, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';

export type DictValue = {
  id: Id;
  dictId: Id;
  dataValue: string;
  dataLabel: string;
  dataStyle?: string;
  sortOrder: number;
  remark?: string;
  disabledFlag?: boolean;
};

type Entry = { id: Id | undefined; dictId?: Id; dictCode?: string };
type Row = Record<string, unknown>;
type Panel = {
  dirty: boolean;
  requestClose: () => Promise<boolean>;
  resetChanges: () => void;
  captureScroll?: () => () => Promise<void>;
};

function validId(value: unknown): value is Id {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value);
}

async function readSaved(id: Id, dictId?: Id): Promise<{ row?: Row; items?: DictValue[] }> {
  if (dictId) {
    const { data } = await dictApi.queryItemList(dictId);
    if (!Array.isArray(data)) return {};
    const items: DictValue[] = data;
    const row = items.find((item) => item.id === id && item.dictId === dictId);
    return row && typeof row.dataLabel === 'string' && typeof row.dataValue === 'string' && Number.isInteger(row.sortOrder)
      ? { row, items }
      : {};
  }
  // 表头筛选是包含匹配。按正整数 ID 升序，完整 ID 排在包含它的更长 ID 前，仍须严格核对主键。
  const { data } = await dictApi.queryPage({
    pageNum: 1,
    pageSize: 10,
    headerFilters: [{ field: 'id', value: id }],
    headerSort: { field: 'id', asc: true },
  });
  const row = data?.list?.find((item: Row) => item.id === id);
  return row && typeof row.dictCode === 'string' && typeof row.dictName === 'string' ? { row } : {};
}

export function useDictEditor<T extends Entry>(
  form: T,
  defaults: T,
  options: { item?: boolean; busy?: () => boolean; refresh: (rows?: DictValue[]) => void }
) {
  const user = useUserStore();
  const resource = options.item ? 'support:dictData' : 'support:dict';
  const canRead = computed(() => user.hasPermission('support:dict:query') && (!options.item || user.hasPermission('support:dictData:query')));
  const visible = ref(false);
  const createdHere = ref(false);
  const notice = ref('');
  const uncertain = ref(false);
  const submitting = ref(false);
  const panel = ref<Panel>();
  const formRef = ref<{ validate: () => Promise<unknown>; clearValidate?: () => void }>();
  const metadata = shallowRef<{ dictCode?: string; updateTime?: string; disabledFlag?: boolean }>();
  const writable = computed(() => {
    if (notice.value) return false;
    if (form.id) return canRead.value && user.hasPermission(resource + ':update');
    return !createdHere.value && user.hasPermission(resource + ':add');
  });
  let generation = 0;
  let session = captureSession();

  function apply(row?: Row, dictId?: Id, dictCode?: string) {
    const fields = row ? Object.keys(defaults).filter((field) => Object.hasOwn(row, field)) : [];
    Object.assign(form, defaults, Object.fromEntries(fields.map((field) => [field, row?.[field]])));
    if (options.item) Object.assign(form, { dictId, dictCode });
    metadata.value = row;
  }

  function onClose() {
    ++generation;
    visible.value = false;
    submitting.value = false;
    createdHere.value = false;
    notice.value = '';
    uncertain.value = false;
    apply();
  }
  onBeforeUnmount(onClose);
  watch(getSessionGeneration, onClose, { flush: 'sync' });
  watch(canRead, (allowed) => {
    if (!allowed && visible.value && form.id) onClose();
  }, { flush: 'sync' });

  function requestClose() {
    return !visible.value || panel.value?.requestClose() || false;
  }

  async function showModal(row?: Row, dictId?: Id, dictCode?: string) {
    const opening = captureSession();
    if (submitting.value || options.busy?.() || (visible.value && !(await requestClose()))) return;
    if (!isCurrentSession(opening)) return;
    if (options.item && (!validId(dictId) || !dictCode || !canRead.value)) return;
    if (row ? !validId(row.id) || !canRead.value : !user.hasPermission(resource + ':add')) return;
    if (row && options.item && row.dictId !== dictId) return;
    ++generation;
    session = opening;
    createdHere.value = false;
    notice.value = '';
    uncertain.value = false;
    apply(row, dictId, dictCode);
    visible.value = true;
  }

  async function submitOnce() {
    if (submitting.value || !visible.value || options.busy?.() || !writable.value || !isCurrentSession(session)) return false;
    if (form.id && panel.value?.dirty === false) return false;
    const ticket = generation;
    const current = () => ticket === generation && visible.value && isCurrentSession(session);
    const { id, dictId, dictCode } = form;
    submitting.value = true;
    let loading = false;
    let saved = false;
    let items: DictValue[] | undefined;
    try {
      if (!formRef.value || !(await formRef.value.validate().then(() => true, () => false))) return false;
      if (!current() || !writable.value || options.busy?.() || form.id !== id || form.dictId !== dictId) return false;
      const restore = panel.value?.captureScroll?.();
      const payload = { ...form };
      if (!id) {
        Reflect.deleteProperty(payload, 'id');
        if (options.item) Reflect.deleteProperty(payload, 'dictCode');
      }
      Loading.show();
      loading = true;
      const create = options.item ? dictApi.createData : dictApi.create;
      const update = options.item ? dictApi.updateData : dictApi.update;
      const write = id ? update : create;
      const result = await write(payload);
      if (!current()) return false;
      saved = true;
      const target = id ?? result.data;
      if (!id) createdHere.value = true;
      if (!canRead.value || !validId(target)) {
        if (!canRead.value) apply();
        notice.value = '已保存，无法重新读取记录，请关闭后核对列表。';
        return false;
      }
      form.id = target;
      const latest = await readSaved(target, dictId);
      if (!current() || !canRead.value || form.id !== target || form.dictId !== dictId) return false;
      if (!latest.row) {
        notice.value = '已保存，未找到匹配记录，请关闭后核对列表。';
        return false;
      }
      items = latest.items;
      apply(latest.row, dictId, dictCode);
      await nextTick();
      if (!current()) return false;
      formRef.value?.clearValidate?.();
      panel.value?.resetChanges();
      await restore?.();
      if (!current()) return false;
      message.success(id ? '修改成功' : '添加成功');
      return true;
    } catch (error) {
      if (!current()) return false;
      const { code } = readSaveFailure(error);
      if (code === 30005 || code === 30002) {
        apply();
        notice.value = saved ? '已保存，当前无法查看记录。' : '当前记录不可访问，请关闭后核对列表。';
      }
      errorReporter.captureError(error);
      if (saved && !notice.value) notice.value = '已保存，重新读取失败，请关闭后核对列表。';
      if (!saved && loading && (code == null || code === 30004)) {
        uncertain.value = true;
        notice.value = '请先核对上次保存结果，再重新打开操作。';
      }
      return false;
    } finally {
      if (loading) Loading.hide();
      if (ticket === generation) submitting.value = false;
      if (saved && current()) options.refresh(items);
    }
  }

  return { panel, formRef, visible, submitting, createdHere, notice, uncertain, metadata, writable, showModal, requestClose, onClose, submitOnce };
}
