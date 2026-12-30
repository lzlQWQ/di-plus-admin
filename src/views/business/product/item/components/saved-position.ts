import type { useRecordList } from '/@/components/framework/record-list';

type Row = { id?: string };

// 仅恢复界面位置。已保存的行严格按主键匹配；新行只使用前后均唯一的业务组合，不凭序号回填身份。
export function savedRows<T extends Row>(before: readonly T[], after: readonly T[], naturalKey: (row: T) => string) {
  const known = new Set(before.flatMap((row) => (row.id ? [row.id] : [])));
  const ids = new Map(after.flatMap((row) => (row.id ? [[row.id, row] as const] : [])));
  const unique = (rows: readonly T[]) => {
    const mapped = new Map<string, T | undefined>();
    for (const row of rows) {
      if (row.id && known.has(row.id)) continue;
      const key = naturalKey(row);
      if (key) mapped.set(key, mapped.has(key) ? undefined : row);
    }
    return mapped;
  };
  const from = unique(before);
  const to = unique(after);
  return (row?: T) => {
    if (!row || before === after) return row;
    if (row.id) return ids.get(row.id);
    const key = naturalKey(row);
    return from.get(key) === row ? to.get(key) : undefined;
  };
}

export function captureRows<T extends Row>(
  list: ReturnType<typeof useRecordList<T>>,
  before: readonly T[],
  rowKey: (row: T) => string,
  naturalKey: (row: T) => string
) {
  const { selected, current } = list;
  return (after: readonly T[]) => {
    const lookup = savedRows(before, after, naturalKey);
    const location = lookup(current);
    list.locate(location && rowKey(location));
    list.table.rowSelection.onChange(
      selected.flatMap((row) => {
        const match = lookup(row);
        return match ? [rowKey(match)] : [];
      })
    );
    return lookup;
  };
}
