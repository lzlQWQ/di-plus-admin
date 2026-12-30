import { computed, shallowRef, type ComputedRef } from 'vue';
import type { SavedColumn, TableColumn } from '/@/components/support/table-operator/table-column-merge';
import { bindExtraColumns, personalColumns } from './company-order';

type Column = {
  dataIndex?: string; reference?: boolean; title?: unknown; width?: unknown;
  personalOrder?: boolean; hidden?: boolean; showFlag?: boolean; visible?: unknown;
};
type Company = { referencesReady: boolean; arranged: readonly Column[] };
export interface ReferenceTable {
  columns: ComputedRef<readonly Column[]>;
  visible: (...keys: string[]) => boolean;
  changed: (settings?: readonly SavedColumn[]) => void;
  ready: ComputedRef<boolean>;
}

/** 内嵌表由 RecordTable 应用个人偏好后告知可见原列。来源增减不触发同一批关联重读。 */
export function useReferenceAnchors() {
  const anchors = shallowRef<ReadonlySet<string>>();
  const changed = (keys?: readonly string[]) => {
    const next = keys && new Set(keys);
    const prior = anchors.value;
    if (next && prior && next.size === prior.size && keys?.every(key => prior.has(key))) return;
    anchors.value = next;
  };
  const ready = computed(() => anchors.value !== undefined);
  const visible = (...keys: string[]) => keys.some(key => anchors.value?.has(key));
  return { changed, ready, visible };
}

/** 主表沿用已有个人设置。来源只向列设置提供标题、列键和宽度，回显函数留在渲染列中。 */
export function useReferenceTable(
  fixed: () => readonly Column[],
  company: (() => Company | null | undefined) | undefined,
  render: () => readonly Column[],
  requireCompany: () => boolean = () => !!company
): ReferenceTable {
  const saved = shallowRef<readonly SavedColumn[]>();
  const changed = (settings?: readonly SavedColumn[]) => { saved.value = settings; };
  const ready = computed(() => saved.value !== undefined && (!requireCompany() || company?.()?.referencesReady === true));
  // 只依据已授权固定列判断目标字段。若依赖渲染列，等待来源读取时会与 enabled 互相等待。
  const anchors = computed(() => {
    const keys = new Set<string>();
    if (!ready.value) return keys;
    const arranged = requireCompany() ? company?.()?.arranged : fixed();
    const shown = (c: Column) => !c.hidden && c.visible !== false && c.showFlag !== false;
    const visible = new Set(arranged?.filter(shown).map(c => c.dataIndex));
    const hidden = new Set(saved.value?.filter(c => !c.showFlag).map(c => c.columnKey));
    for (const column of fixed()) {
      const { dataIndex } = column;
      if (shown(column) && dataIndex && visible.has(dataIndex) && !hidden.has(dataIndex)) keys.add(dataIndex);
    }
    return keys;
  });
  const visible = (...keys: string[]) => keys.some(key => anchors.value.has(key));
  const available = computed(() => {
    const list = render();
    const native = new Set(list.filter(c => c.reference !== true).map(c => c.dataIndex));
    const settings = new Map<string, TableColumn>();
    const columns = list.filter(column => {
      if (column.reference !== true) return true;
      const { dataIndex, title, width } = column;
      if (!ready.value || !dataIndex || native.has(dataIndex) || settings.has(dataIndex) || typeof title !== 'string') return false;
      settings.set(dataIndex, { dataIndex, title, ...(typeof width === 'number' ? { width } : {}) });
      return true;
    });
    return { columns, settings };
  });
  bindExtraColumns(fixed, () => [...available.value.settings.values()]);
  const columns = computed(() => {
    const { columns: list, settings } = available.value;
    const base = fixed();
    // 个人隐藏全部固定列时，空数组本身关联着可恢复的授权原列，不能因展开语法改用另一个空数组。
    if (!list.length && !base.length) return base;
    return personalColumns(base, list, new Set(settings.keys()), saved.value);
  });
  return { columns, visible, changed, ready };
}
