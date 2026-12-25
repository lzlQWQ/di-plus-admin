import { toRaw } from 'vue';

// 用当前列对象关联权限过滤后的原始列，仅在公司编辑期间使用。不会序列化进个人设置。
const defaults = new WeakMap<object, readonly object[]>();
export function rememberDefaults(columns: object[], authorized: readonly object[]) {
  for (const column of columns) defaults.set(toRaw(column), authorized);
  return columns;
}
export function designColumns(columns: readonly object[]) {
  return columns.length ? defaults.get(toRaw(columns[0])) ?? columns : columns;
}

// 公司顺序确定新列的位置，个人偏好只重排本人设置过的列。
export function companyOrder<T extends { personalOrder?: boolean }>(columns: T[], order: string[], key: (c: T) => string, editing: boolean) {
  const personal = columns.filter((c) => c.personalOrder);
  const ranks = new Map(order.map((value, index) => [value, index]));
  const rank = (c: T) => ranks.get(key(c)) ?? order.length;
  const sorted = [...columns].sort((a, b) => rank(a) - rank(b));
  if (editing || !personal.length) return sorted;
  let i = 0;
  return sorted.map((c) => (c.personalOrder ? personal[i++] : c));
}

// 当前表可能因权限、状态或分组缺少某些列，调整时保留其在公司配置内的位置。
export function moveColumn(keys: string[], from: number, to: number, previous: string[]) {
  const moved = [...keys];
  if (from < 0 || to < 0 || from >= keys.length || to >= keys.length || from === to) return [...previous];
  moved.splice(to, 0, ...moved.splice(from, 1));
  const active = new Set(keys);
  const result = previous.map((k) => (active.has(k) ? moved.shift()! : k));
  return result.concat(moved);
}
