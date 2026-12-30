import { computed, ref, watch } from 'vue';
import { modules, type Module } from '/@/components/business/design/modules';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';

type Key = Id | null | undefined;
type Keys = Key | readonly Key[];
type Projection = {
  source: Module;
  label: string;
  slot: string;
  enabled: () => boolean;
  view?: 'list' | 'detail';
};
type Reference<Row> = Projection & { ids: (row: Row) => Keys };

// 跳过未选择和树根哨兵。业务主键已是字符串，不把编码、数组下标或外部数值当作关联键。
function keys(value: Keys): Id[] {
  return [...new Set((Array.isArray(value) ? value : [value]).filter(
    (id): id is Id => typeof id === 'string' && !!id && id.trim() === id && id !== '0'
  ))];
}

export function archiveColumnVisible(columns: readonly object[], field: string) {
  return columns.some((column) => 'dataIndex' in column && column.dataIndex === field && !('hidden' in column && column.hidden));
}

export function expandedArchiveRows<Row extends { id: Id }>(rows: readonly Row[], expanded: readonly Id[]) {
  const open = new Set(expanded);
  const visible: Row[] = [];
  function collect(items: readonly Row[]) {
    for (const item of items) {
      visible.push(item);
      const children = (item as Row & { children?: Row[] }).children;
      if (children && open.has(item.id)) collect(children);
    }
  }
  collect(rows);
  return visible;
}

function useKeys(scope: Projection, selected: () => readonly Id[], refreshKey?: () => unknown) {
  const user = useUserStore();
  const enabled = () => user.permissionsReady && scope.enabled() && user.hasPermission(modules[scope.source].permission + ':query');
  const ids = computed(() => new Set(enabled() ? selected() : []));
  const projection = useReferenceFields<{ id: Id }>({
    source: scope.source, label: scope.label, slot: scope.slot, view: scope.view ?? 'list', enabled,
    rows: () => Array.from(ids.value, (id) => ({ id })), id: (item) => item.id, refreshKey,
  });
  const columns = computed(() =>
    enabled() && !projection.loading.value && !projection.failed.value ? projection.columns.value : []
  );
  return { ids, columns };
}

// 引用列只进显示层。多选按原顺序逐个取值，保留缺失项的占位，避免错配到相邻档案。
export function useArchiveColumns<Row extends object>(rows: () => readonly Row[], references: Reference<Row>[]) {
  // 投影前会把来源主键转换为临时行。用原列表的响应区分相同主键的重新查询，避免临时行反复触发请求。
  const current = computed(rows);
  const groups = references.map((scope) => {
    const { ids, columns } = useKeys(scope, () => current.value.flatMap((row) => keys(scope.ids(row))), () => current.value);
    return computed(() => columns.value.map((column) => {
      const display = (record: object, header = false) => {
        if (!columns.value.includes(column)) return '';
        const empty = header ? '' : '—';
        return keys(scope.ids(record as Row)).map((id) => {
          if (!ids.value.has(id)) return empty;
          return header ? column.headerValue({ id }) : column.companyDisplay({ id });
        }).join('、') || empty;
      };
      return {
        ...column, headerQuery: 'resize' as const,
        companyDisplay: (record: object) => display(record),
        headerValue: (record: object) => display(record, true),
      };
    }));
  });
  return computed(() => groups.flatMap((group) => group.value));
}

// 搜索输入、编辑行、切换勾选不会重建所有列或重置列宽。新增列不写入原列表的公司配置或草稿。
export function useArchiveTable<Row extends object>(
  base: () => readonly object[],
  rows: () => readonly Row[],
  references: Reference<Row>[]
) {
  const columns = useArchiveColumns(rows, references);
  return computed(() => {
    const original = base();
    if (!columns.value.length) return original;
    const last = original[original.length - 1];
    if (last && 'dataIndex' in last && last.dataIndex === 'actions') return [...original.slice(0, -1), ...columns.value, last];
    return [...original, ...columns.value];
  });
}

// 原生选择器不改 label、value、搜索或提交值。关闭后只保留当前选中档案，候选下拉展开时再批量加载。
export function useArchiveOptions(scope: Projection & {
  selected: () => Keys;
  options: () => readonly Key[];
  names?: () => readonly { value: Id; label: string }[];
}) {
  const open = ref(false);
  watch(scope.enabled, (visible) => { if (!visible) open.value = false; });
  const selected = computed(() => keys(scope.selected()));
  const labels = computed(() => new Map(scope.names?.().map(({ value, label }) => [value, label] as const)));
  const enabled = () => scope.enabled() && (open.value || !!selected.value.length);
  const { ids, columns } = useKeys({ view: 'detail', ...scope, enabled }, () =>
    open.value ? [...selected.value, ...keys(scope.options())] : selected.value
  );
  function text(value: unknown) {
    if (typeof value !== 'string' || !ids.value.has(value)) return '';
    return columns.value.flatMap((column) => {
      const display = column.companyDisplay({ id: value });
      return display && display !== '—' ? [column.title + ' ' + display] : [];
    }).join(' · ');
  }
  return {
    dropdown: (visible: boolean) => { open.value = visible; },
    text,
    selection: () => selected.value.flatMap((id) => {
      const detail = text(id);
      if (!detail) return [];
      const name = selected.value.length > 1 && labels.value.get(id);
      return [name ? name + ' · ' + detail : detail];
    }).join('；'),
  };
}

type TreeOption = { value: Key; children?: readonly TreeOption[] };
export function treeOptionIds(options: readonly TreeOption[], expanded?: ReadonlySet<Id>): Id[] {
  return options.flatMap(({ value, children }) => [
    ...keys(value),
    ...(children && (!expanded || (value && expanded.has(value))) ? treeOptionIds(children, expanded) : []),
  ]);
}
