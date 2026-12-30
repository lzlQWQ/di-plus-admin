import type { FieldPermissionCatalogGroup } from '/@/api/system/permission-model';

// 只改变展示次序：完整模块编码、名称和“业务单据·生产订单”等目录末级名称优先，其余沿用权限目录顺序。
export function rankedModules<T extends Pick<FieldPermissionCatalogGroup, 'resourceCode' | 'resourceName'>>(groups: T[], words: string[]) {
  if (!words.length) return groups;
  const terms = new Set(words);
  const exact: T[] = [], qualified: T[] = [], other: T[] = [];
  for (const group of groups) {
    const name = group.resourceName.trim().toLowerCase();
    const leaf = name.slice(name.lastIndexOf('·') + 1).trim();
    if (terms.has(group.resourceCode.toLowerCase()) || terms.has(name)) exact.push(group);
    else if (terms.has(leaf) || (/(档案|主档)$/.test(leaf) && terms.has(leaf.slice(0, -2)))) qualified.push(group);
    else other.push(group);
  }
  return [...exact, ...qualified, ...other];
}

export function matchModule(input: string, option?: { label?: unknown; value?: unknown }) {
  const text = [option?.label, option?.value].join(' ').toLowerCase();
  return input.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
}
