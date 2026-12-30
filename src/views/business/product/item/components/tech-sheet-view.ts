import { computed, h, nextTick, ref, watch, type Ref } from 'vue';
import { message } from 'ant-design-vue';
import { useRecordList } from '/@/components/framework/record-list';
import type { DetailRow } from '/@/components/business/design/row-columns';
import { captureRows } from '/@/views/business/product/item/components/saved-position';
import { referenceText, useItemColors, useItemSizes } from '/@/views/business/product/item/components/variant-reference';
import type { Item } from '/@/api/business/product/item/item-model';
import type { useUserStore } from '/@/store/modules/system/user';

export const optionWidth = { minWidth: 'min(440px, calc(100vw - 24px))', maxWidth: 'calc(100vw - 24px)' };
export function SheetOption({ entry }: { entry: { label?: unknown; value?: unknown; referenceText?: unknown } }) {
  const label = typeof entry.label === 'string' ? entry.label : typeof entry.value === 'string' ? entry.value : '';
  if (typeof entry.referenceText !== 'string' || !entry.referenceText) return label;
  const clip = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
  return h('span', {
    title: label + '\u3000' + entry.referenceText,
    style: { display: 'flex', alignItems: 'baseline', gap: '12px', minWidth: 0 },
  }, [
    h('span', { style: { ...clip, flex: '0 1 auto', minWidth: '34%' } }, label),
    h('span', { style: { ...clip, flex: '1 1 52%', fontSize: '0.93em', opacity: 0.82 } }, entry.referenceText),
  ]);
}

// 只有候选来自当前款色/款码档案。保存的 styleSize、styleColor 是文本快照，不按同码回填来源。
export type SheetReference = { referenceId?: string };
export function useSheetVariants(
  item: () => Item, axis: 'styleSize' | 'styleColor', enabled: () => boolean,
  config?: { compact?: boolean; visibleCandidates?: () => SheetReference[] | undefined }
) {
  const all = computed(() => {
    const current = item();
    const variants = axis === 'styleSize'
      ? current.sizes?.map(({ code, name, disabledFlag, sizeId }) => ({ code, name, disabledFlag, referenceId: sizeId }))
      : current.colors?.map(({ code, name, disabledFlag, colorId }) => ({ code, name, disabledFlag, referenceId: colorId }));
    return (variants ?? []).flatMap(({ code, name, disabledFlag, referenceId }) =>
      code ? [{ value: code, label: name && (!config?.compact || name !== code) ? code + ' · ' + name : code, disabledFlag, referenceId }] : []
    );
  });
  const candidates = computed(() => all.value.filter((row) => !row.disabledFlag));
  const fields = axis === 'styleSize' ? useItemSizes : useItemColors;
  const source = fields<SheetReference>({
    rows: () => config?.visibleCandidates?.() ?? candidates.value, id: (row) => row.referenceId, enabled,
  });
  function option(row: typeof all.value[number]) {
    const text = row.disabledFlag ? '' : referenceText(source.columns.value, row);
    return { value: row.value, label: row.label, ...(text && { referenceText: text }) };
  }
  const options = computed(() => candidates.value.map(option));
  const withHistorical = (code: string) => all.value.filter((row) => !row.disabledFlag || row.value === code).map(option);
  return { candidates, options, withHistorical, ...source };
}

type Sheet<R> = { version: number; rows: R[]; approvedFlag?: boolean | null };
type Props = { item: Item; captureScroll?: () => (() => Promise<void>) | undefined };
type Staff = Pick<ReturnType<typeof useUserStore>, 'sessionGeneration' | 'permissionVersion'>;

// 主档版本变化仅刷新当前独立工作表。换款、换组或授权有变时，旧数据、选择和查询必须一起失效。
export function watchSheetSource(
  props: Props,
  user: Staff,
  group: () => string,
  visible: () => boolean,
  hasDraft: () => boolean,
  load: (retain?: boolean) => Promise<void>
) {
  watch(
    () => [props.item.id, group(), user.sessionGeneration, user.permissionVersion, visible(), props.item.version] as const,
    (next, old) => {
      const same = !!old && next.slice(0, -1).every((value, i) => old[i] === value);
      if (same && (old?.[5] === next[5] || hasDraft())) return;
      void load(same);
    },
    { immediate: true }
  );
}

function complete<R extends DetailRow>(sheet: Sheet<R>, previous?: number, draft?: R[]) {
  if (!Number.isSafeInteger(sheet?.version) || sheet.version < 0 || !Array.isArray(sheet.rows)) return false;
  const found = new Set<string>();
  for (const row of sheet.rows) {
    if (typeof row?.id !== 'string' || !row.id || found.has(row.id)) return false;
    found.add(row.id);
  }
  if (draft) {
    if (previous == null || sheet.version <= previous || sheet.rows.length !== draft.length) return false;
    if (draft.some(({ id }) => id && !found.has(id))) return false;
  }
  return true;
}

export function useSheetView<R extends DetailRow>(props: Props, options: {
  rows: Ref<R[]>;
  visible: Ref<R[]>;
  busy: Readonly<Ref<boolean>>;
  stale: Ref<boolean>;
  version: () => number | undefined;
  fields: (row: R) => object;
  apply: (sheet: Sheet<R>, retain: boolean) => void;
}) {
  const keys = new WeakMap<R, string>();
  let serial = 0;
  function rowKey(row: R) {
    if (row.id) return row.id;
    if (!keys.has(row)) keys.set(row, 'draft-' + ++serial);
    return keys.get(row)!;
  }
  const list = useRecordList(() => options.visible.value, { key: rowKey, disabled: () => options.busy.value });
  const readbackWarning = ref('');
  let savedAfter: number | undefined;
  // useRecordList 会在替换数据后的 post 阶段清理旧选择，且提交锁定期间禁止勾选。
  let afterUnlock: (() => void) | undefined;
  watch(options.busy, (locked) => {
    if (locked || !afterUnlock) return;
    const restore = afterUnlock;
    afterUnlock = undefined;
    restore();
  }, { flush: 'post' });

  function capture(active: () => boolean, mode: 'write' | 'refresh' | 'load' = 'write') {
    afterUnlock = undefined;
    const retain = mode !== 'load';
    if (!retain) savedAfter = undefined;
    // 主档保存会统一还原整页的滚动位置。异步子表刷新不得将其再次覆盖。
    const restoreScroll = mode === 'write' ? props.captureScroll?.() : undefined;
    const prior = options.rows.value.slice();
    const restoreRows = retain && (list.current || list.selected.length)
      ? captureRows(list, prior, rowKey, (row) => JSON.stringify([
          options.fields(row),
          Object.entries(row.rowExtensions ?? {}).sort(([a], [b]) => a.localeCompare(b)),
        ]))
      : undefined;
    const version = options.version();
    return async (data: Sheet<R>, completed?: string) => {
      if (!active()) return false;
      if (completed) savedAfter = version;
      if (
        !complete(data, version, completed ? prior : undefined) ||
        (retain && version != null && data.version < version) ||
        (savedAfter != null && data.version <= savedAfter)
      ) {
        options.stale.value = true;
        readbackWarning.value = savedAfter != null
          ? (completed || '已保存') + '，但返回的版本或明细不完整，请刷新本页核对。'
          : '读取的分组资料不完整，请刷新本页重试。';
        message.warning(readbackWarning.value);
        return false;
      }
      savedAfter = undefined;
      readbackWarning.value = '';
      options.apply(data, retain);
      if (retain) {
        await nextTick();
        if (!active()) return false;
        if (restoreRows) {
          const restore = () => {
            if (active()) restoreRows(options.visible.value);
          };
          if (options.busy.value) afterUnlock = restore;
          else restore();
        }
        try {
          await restoreScroll?.();
        } catch {
          // 数据已回填，滚动恢复异常不能把写入误判为失败。
          if (active()) message.warning('未能恢复表格滚动位置');
        }
      }
      if (!active()) return false;
      if (completed) message.success(completed);
      return true;
    };
  }
  return { list, rowKey, capture, readbackWarning };
}
