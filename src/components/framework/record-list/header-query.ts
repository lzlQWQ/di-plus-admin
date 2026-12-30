export interface HeaderQuery {
  headerFilters?: { field: string; value: string }[];
  headerSort?: { field: string; asc: boolean };
}

export const headerLabels: Record<string, [string, string]> = {
  imageIds: ['无图', '有图'],
  images: ['无图', '有图'],
  imageFileId: ['无图', '有图'],
  imageFile: ['无图', '有图'],
  garmentFile: ['无图', '有图'],
  disabledFlag: ['启用', '停用'],
  setFlag: ['普通款', '套装'],
  splitBrandFlag: ['不分品牌', '分品牌'],
  approvedFlag: ['未审核', '已审核'],
  commonFlag: ['否', '是'],
  threadFlag: ['否', '是'],
  administratorFlag: ['否', '是'],
  readFlag: ['未读', '已读'],
  lockFlag: ['未锁定', '已锁定'],
  priceApprovedFlag: ['未审核', '已审核'],
  successFlag: ['失败', '成功'],
};

export function displayValue(value: unknown, field: string) {
  if (typeof value === 'boolean') return (headerLabels[field] || ['否', '是'])[Number(value)];
  if (Array.isArray(value)) return value.join('、');
  return String(value ?? '');
}

export function queryLocal<T extends object>(
  rows: readonly T[],
  query: HeaderQuery,
  getValue?: (row: T, field: string) => unknown,
  compare?: (field: string, left: unknown, right: unknown) => number | undefined,
  sources?: WeakMap<object, object>
): readonly T[] {
  const { headerFilters = [], headerSort } = query;
  if (!headerFilters.length && !headerSort) return rows;
  const value = (row: T, field: string) => (getValue ? getValue(row, field) : (row as Record<string, unknown>)[field]);
  const filtered = rows.flatMap<T>((row) => {
    const children = (row as { children?: T[] }).children;
    const branch = children?.length ? queryLocal(children, query, getValue, compare, sources) : undefined;
    if (
      !branch?.length &&
      !headerFilters.every(({ field, value: term }) => {
        const raw = value(row, field);
        return typeof raw === 'boolean'
          ? [displayValue(raw, field), String(Number(raw)), String(raw)].includes(term)
          : displayValue(raw, field).includes(term);
      })
    )
      return [];
    if (!branch) return [row];
    const copy = { ...row, children: branch };
    sources?.set(copy, row);
    return [copy];
  });
  if (headerSort) {
    const { field, asc } = headerSort;
    filtered.sort((a, b) => {
      const left = value(a, field);
      const right = value(b, field);
      const diff = compare?.(field, left, right) ?? (
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : displayValue(left, field).localeCompare(displayValue(right, field), 'zh-CN', { numeric: true }));
      return asc ? diff : -diff;
    });
  }
  return filtered;
}
