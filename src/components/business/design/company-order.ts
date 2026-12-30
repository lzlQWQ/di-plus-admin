import { shallowReactive, toRaw, watch } from 'vue';
import type { SavedColumn, TableColumn } from '/@/components/support/table-operator/table-column-merge';

// 用当前列对象关联权限过滤后的原始列，仅在公司编辑期间使用。不会序列化进个人设置。
type Preference = { authorized: readonly object[]; saved: readonly SavedColumn[] };
const defaults = new WeakMap<object, Preference>();
export function rememberDefaults<T extends object>(columns: T[], authorized: readonly object[], saved: readonly SavedColumn[] = []) {
  const value = { authorized, saved };
  defaults.set(toRaw(columns), value);
  for (const column of columns) defaults.set(toRaw(column), value);
  return columns;
}
function preference(columns: readonly object[]) {
  return defaults.get(toRaw(columns)) ?? (columns.length ? defaults.get(toRaw(columns[0])) : undefined);
}
export function designColumns(columns: readonly object[]) {
  return preference(columns)?.authorized ?? columns;
}

// 二次校验个人设置时，固定列可能全部隐藏。空数组没有首列可追溯，必须把设置绑定到结果数组。
// 公司设计恢复的是当前仍有权限的原始列，不可从旧的个人设置中恢复已撤权列。
export function permittedColumns<T extends { dataIndex?: unknown }>(
  input: T[],
  permit: (column: T) => boolean,
  options: { fallback?: () => T[]; first?: T } = {}
): T[] {
  const current = preference(input);
  const filtered = input.filter(permit);
  let result = filtered.length === input.length ? input : filtered;
  // 用户已明确隐藏的固定列不能因引用列一并失去锚点而被默认列重新打开。
  const chosen = current?.saved.some(c => !c.showFlag || c.columnKey?.startsWith('ext_'));
  if (!result.length && !chosen && options.fallback) result = options.fallback().filter(permit);
  const first = options.first;
  if (first && permit(first)) {
    const fixed = result.find(c => c.dataIndex === first.dataIndex) ?? { ...first };
    result = [fixed, ...result.filter(c => c.dataIndex !== first.dataIndex)];
  }
  if (!current) return result;
  const authorized = current.authorized.filter(c => permit(c as T));
  return rememberDefaults(result, authorized, current.saved);
}

// 个人列设置和公司设计接收同一份固定列。按表实例取得当前可用的扩展列，不把渲染函数写入个人设置。
type ExtraReader = () => readonly TableColumn[];
const extras = shallowReactive(new WeakMap<readonly object[], Map<number, ExtraReader>>());
let nextReaderId = 0;
export function bindExtraColumns(columns: () => readonly object[], read: ExtraReader) {
  // 公司扩展、各来源引用分别登记。同一个表格在切换权限、列设置和卸载时只移除自己的登记。
  const token = nextReaderId++;
  watch(() => toRaw(columns()), (source, _, cleanup) => {
    const readers = new Map(extras.get(source));
    readers.set(token, read);
    extras.set(source, readers);
    cleanup(() => {
      const remaining = new Map(extras.get(source));
      remaining.delete(token);
      if (remaining.size) extras.set(source, remaining);
      else extras.delete(source);
    });
  }, { immediate: true, flush: 'sync' });
}
export function extraColumns(columns: readonly object[]) {
  const result = new Map<string, TableColumn>();
  // 数组切换时各个同步监听的触发顺序可能变化，始终以最初的登记顺序决定列序和同键优先级。
  const readers = [...(extras.get(toRaw(columns)) ?? [])].sort(([a], [b]) => a - b);
  for (const [, read] of readers) {
    for (const column of read()) {
      if (!result.has(column.dataIndex)) result.set(column.dataIndex, column);
    }
  }
  return [...result.values()];
}

export function personalColumns<T extends { dataIndex?: string; personalOrder?: boolean }>(
  base: readonly object[], available: T[], dynamic: ReadonlySet<string>, saved = preference(base)?.saved
) {
  if (!saved?.length || !dynamic.size) return available;
  const byKey = new Map(saved.map(c => [c.columnKey, c]));
  const result = available.flatMap(column => {
    const key = column.dataIndex;
    const setting = key && dynamic.has(key) ? byKey.get(key) : undefined;
    if (!setting) return [column];
    if (!setting.showFlag) return [];
    return [{ ...column, ...(setting.width ? { width: setting.width } : {}), personalOrder: true }];
  });
  const rank = (column: T) => byKey.get(column.dataIndex ?? '')?.sort ?? Infinity;
  const personal = result.filter(c => c.personalOrder).sort((a, b) => rank(a) - rank(b));
  let i = 0;
  return result.map(c => c.personalOrder ? personal[i++] : c);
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
