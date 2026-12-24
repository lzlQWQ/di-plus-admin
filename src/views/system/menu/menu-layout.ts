import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
import { ROOT_ID, type Id } from '/@/types/id';
import type { MenuPosition } from '/@/api/system/menu-api';

export type LayoutRow = MenuPosition & {
  menuName: string;
  menuType: number;
  disabledFlag: boolean;
  visibleFlag: boolean;
};

export type Placement = 'before' | 'after' | 'inside';

export function navigationRows(rows: Omit<LayoutRow, 'targetParentId'>[]): LayoutRow[] {
  return rows.filter((row) => row.menuType !== MENU_TYPE_ENUM.POINTS.value).map((row) => ({ ...row, targetParentId: row.parentId }));
}

export function directory(row: LayoutRow) {
  return row.menuType === MENU_TYPE_ENUM.CATALOG.value;
}

// 采用统一的先序遍历，目录随其所有子项一起移动，不依赖 UI 的展开或过滤状态。
export function outline(rows: LayoutRow[]) {
  const groups = new Map<Id, LayoutRow[]>();
  for (const row of rows) {
    const list = groups.get(row.targetParentId) || [];
    list.push(row);
    groups.set(row.targetParentId, list);
  }
  const result: { row: LayoutRow; depth: number; path: string }[] = [];
  const seen = new Set<Id>();
  function visit(parent: Id, ancestors: string[]) {
    for (const row of groups.get(parent) || []) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      const parts = [...ancestors, row.menuName];
      result.push({ row, depth: ancestors.length, path: parts.join(' / ') });
      visit(row.id, parts);
    }
  }
  visit(ROOT_ID, []);
  return result;
}

export function positions(rows: LayoutRow[]): MenuPosition[] {
  return outline(rows).map(({ row: { id, parentId, sort, targetParentId } }) => ({ id, parentId, sort, targetParentId }));
}

export function moveRow(rows: LayoutRow[], source: Id, target: Id, placement: Placement): LayoutRow[] | string {
  const byId = new Map(rows.map((item) => [item.id, item]));
  const item = byId.get(source);
  const anchor = byId.get(target);
  if (!item || source === target || (!anchor && (target !== ROOT_ID || placement !== 'inside'))) return '请选择其他位置';
  const parent = placement === 'inside' ? target : anchor!.targetParentId;
  const seen = new Set([item.id]);
  for (let id = parent; id !== ROOT_ID;) {
    const ancestor = byId.get(id);
    if (seen.has(id)) return '不能移动到自身或下级';
    if (!ancestor || !directory(ancestor)) return '请选择目录';
    if (item.parentId !== parent && (ancestor.disabledFlag || !ancestor.visibleFlag)) return '请移至已启用且可见的目录';
    seen.add(id);
    id = ancestor.targetParentId;
  }
  const result = rows.filter((row) => row.id !== source);
  if (result.some((row) => row.targetParentId === parent && row.menuName === item.menuName)) return '目标目录已有同名菜单';
  const index = placement === 'inside' ? result.length : result.findIndex((row) => row.id === target) + Number(placement === 'after');
  result.splice(index, 0, { ...item, targetParentId: parent });
  return result;
}
