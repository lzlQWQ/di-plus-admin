import { computed, nextTick, onBeforeUnmount, shallowRef, watch, type Ref } from 'vue';
import { Modal, message } from 'ant-design-vue';
import type { useRecordList } from '/@/components/framework/record-list';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import { savedRecord } from './saved-record';

interface Archive {
  archiveId?: Id | null;
  archiveVersion?: number;
  extensionVersion?: number;
}

interface DeleteRequest {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: { id: Id; version: number }[];
}

/** 批量写接口不返回逐行主键，必须以本档重读的整表作为新基线，不能按行序绑定。 */
export function checkSavedRows(
  before: readonly { id?: Id; version?: number }[],
  latest: readonly { id: Id; version: number; supplierId?: Id; factoryId?: Id }[],
  archiveId: Id
) {
  const oldIds = new Set(before.map((row) => row.id).filter(Boolean));
  const current = new Map(latest.map((row) => [row.id, row]));
  if (current.size !== latest.length || latest.some((row) => (row.supplierId ?? row.factoryId) !== archiveId || !savedRecord(row, row.id)) ||
      before.some((row) => row.id && !savedRecord(current.get(row.id), row.id, row.version, true)) ||
      latest.filter((row) => !oldIds.has(row.id)).length < before.filter((row) => !row.id).length) {
    throw new Error('明细主键或版本与当前档案不匹配');
  }
}

/** 附件、付款方式、生产线均独立保存，删除持久化行后会重新读取整个页签。 */
export function useChildTable<Row extends { id?: Id; version?: number }>(
  props: Archive,
  rows: Ref<Row[]>,
  list: Pick<ReturnType<typeof useRecordList<Row>>, 'current' | 'selected' | 'locate' | 'clear'>,
  options: {
    name: string;
    deleteHint?: string;
    checkedOnly?: boolean;
    key: (row: Row) => string;
    draft: (row: Row) => boolean;
    dirty: () => Row[];
    locked: () => boolean;
    failed: () => boolean;
    canQuery: () => boolean;
    canDelete: () => boolean;
    deleting: Ref<boolean>;
    remove: (request: DeleteRequest) => Promise<unknown>;
    refresh: () => Promise<void>;
    changed: () => void;
  }
) {
  const childTable = shallowRef<{
    reset(): void;
    allColumnsHidden?: boolean;
    focusRow(key: string, field?: string, focus?: boolean): Promise<boolean>;
  }>();
  const located = shallowRef<string>();
  let mounted = true;
  let cancelDialog: (() => void) | undefined;
  let location = 0;

  // 自动定位只高亮新行，不能把未勾选的新行变为删除对象。
  const targets = computed(() => {
    if (list.selected.length || options.checkedOnly) return list.selected;
    return list.current && options.key(list.current) !== located.value ? [list.current] : [];
  });
  watch(() => list.current, (row) => {
    if (!row || options.key(row) !== located.value) located.value = undefined;
  });

  function clearSelection() {
    ++location;
    located.value = undefined;
    list.clear();
    list.locate(undefined);
  }

  function append(row: Row, field?: string) {
    if (!mounted || !props.archiveId || !options.canQuery() || options.failed() || options.locked()) return;
    if (!childTable.value || childTable.value.allColumnsHidden) {
      message.warning('当前所有列均已隐藏，请先在列设置中恢复需要填写的列');
      return;
    }
    childTable.value.reset();
    clearSelection();
    const key = options.key(row);
    const ticket = location;
    const session = captureSession();
    rows.value = [...rows.value, row];
    // 等待表头查排重置后再定位，避免上一轮可见范围清掉刚设置的当前行。
    void nextTick(() => {
      if (!mounted || ticket !== location || !isCurrentSession(session) || !rows.value.some(item => options.key(item) === key)) return;
      located.value = key;
      list.locate(key);
      // 用户新增空行时直接开始填写。后台批量上传完成时只滚动，不抢走当前输入焦点。
      void childTable.value?.focusRow(key, field, !!field);
    });
  }

  function ask(title: string, content?: string, danger = false) {
    if (!mounted || cancelDialog) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const finish = (ok: boolean) => {
        if (cancelDialog !== cancel) return;
        cancelDialog = undefined;
        resolve(ok);
      };
      const cancel = () => {
        finish(false);
        dialog?.destroy();
      };
      cancelDialog = cancel;
      const dialog = Modal.confirm({
        title,
        content,
        okButtonProps: { danger },
        onOk: () => finish(true),
        onCancel: () => finish(false),
        afterClose: () => finish(false),
      });
    });
  }

  function snapshot() {
    const { archiveId, archiveVersion, extensionVersion } = props;
    const session = captureSession();
    const source = rows.value;
    const checked = [...list.selected];
    const currentRow = list.current;
    const current = () => mounted && isCurrentSession(session) && archiveId === props.archiveId &&
      archiveVersion === props.archiveVersion && extensionVersion === props.extensionVersion && options.canQuery();
    const valid = () => current() && !options.locked() && source === rows.value && currentRow === list.current &&
      checked.length === list.selected.length && checked.every((row, i) => row === list.selected[i]);
    return { archiveId, archiveVersion, extensionVersion, current, valid };
  }

  async function confirmDiscard() {
    if (!options.dirty().length) return true;
    const state = snapshot();
    return state.valid() && await ask(`放弃未保存的${options.name}修改？`, '未保存的新增和修改将丢失。') && state.valid();
  }

  async function requestRefresh() {
    const state = snapshot();
    if (!state.archiveId || !state.valid() || !(await confirmDiscard()) || !state.valid()) return;
    await options.refresh();
  }

  async function handleDelete() {
    const state = snapshot();
    const { archiveId, archiveVersion, extensionVersion } = state;
    if (!archiveId || !state.valid() || options.failed() || !targets.value.length || cancelDialog) return;
    const selected = new Set(targets.value);
    const persisted = targets.value.filter(row => !options.draft(row));
    if (!persisted.length) {
      rows.value = rows.value.filter(row => !selected.has(row));
      clearSelection();
      return;
    }
    if (!options.canDelete()) return;
    const otherChanges = () => options.dirty().some(row => !selected.has(row));
    if (otherChanges()) {
      message.warning(`其他${options.name}行有未保存的修改，请先保存或放弃修改再删除`);
      return;
    }
    if (archiveVersion == null || extensionVersion == null || persisted.some(row => !row.id || row.version == null)) {
      message.warning('档案或明细版本信息缺失，请刷新后重试');
      return;
    }
    const items = persisted.map(row => ({ id: row.id!, version: row.version! }));
    if (!(await ask(`确认删除选中的 ${selected.size} 条${options.name}？`, options.deleteHint, true))) return;
    if (!state.valid() || options.failed() || !options.canDelete()) return;
    if (persisted.some((row, i) => row.id !== items[i].id || row.version !== items[i].version) || otherChanges()) {
      message.warning('已选行或未保存内容已变化，请重新核对');
      return;
    }
    options.deleting.value = true;
    try {
      await options.remove({ archiveId, version: archiveVersion, extensionVersion, rows: items });
      if (!state.current()) return;
      clearSelection();
      rows.value = rows.value.filter(row => !selected.has(row));
      message.success(`${options.name}已删除`);
      await options.refresh();
      if (state.current()) options.changed();
    } catch (error) {
      if (state.current() && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (mounted) options.deleting.value = false;
    }
  }

  watch(() => [props.archiveId, props.archiveVersion, props.extensionVersion], () => cancelDialog?.(), { flush: 'sync' });
  onBeforeUnmount(() => {
    mounted = false;
    cancelDialog?.();
  });
  return { childTable, append, clearSelection, targets, confirmDiscard, requestRefresh, handleDelete };
}
