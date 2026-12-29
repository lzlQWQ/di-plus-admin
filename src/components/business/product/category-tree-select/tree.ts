import type { ProductCategoryVO } from '/@/api/business/product/category/category-model';
import type { Id } from '/@/types/id';

export interface CategoryNode extends ProductCategoryVO {
  key: Id;
  value: Id;
  title: string;
  disabled?: boolean;
  children?: CategoryNode[];
}

// 分类平铺结果已经过行级过滤。缺少父节点的记录作为可见根项，保持服务端同级排序。
export function buildTree(rows: ProductCategoryVO[], label: (row: ProductCategoryVO) => string, parentVisible: boolean, excludeId?: Id) {
  const nodes = new Map<Id, CategoryNode>();
  for (const row of rows) nodes.set(row.id, { ...row, key: row.id, value: row.id, title: label(row) });
  const roots: CategoryNode[] = [];
  for (const node of nodes.values()) {
    // 当前节点可能已被筛掉，仍须排除以它为父级的分支。其他不可见父级的子项继续作为可见根。
    if (excludeId && (node.id === excludeId || (parentVisible && node.parentId === excludeId))) continue;
    const parent = parentVisible && node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) (parent.children ??= []).push(node);
    else roots.push(node);
  }
  // 只遍历可达分支，停用父节点的下级保留展示，但不能再作为新关联。
  const pending = [...roots];
  while (pending.length) {
    const parent = pending.pop()!;
    for (const child of parent.children ?? []) {
      if (parent.disabled) child.disabled = true;
      pending.push(child);
    }
  }
  return roots;
}

// 选择器可能收到刷新或切换记录前的旧事件，提交给表单前再按当前可见树核对。
export function selectableCategory(nodes: CategoryNode[], id: Id) {
  const pending = [...nodes];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.disabled) continue;
    if (node.id === id) return true;
    for (const child of node.children ?? []) pending.push(child);
  }
  return false;
}

// 只检索已经过权限与物料类型过滤的显示名称。保留祖先，避免同名分类失去上下文。
export function filterCategories(
  nodes: CategoryNode[],
  keyword: string,
  searchText: (node: CategoryNode) => string = (node) => node.title
): CategoryNode[] {
  const term = keyword.trim().toLowerCase();
  if (!term) return nodes;
  return nodes.flatMap((node) => {
    if (searchText(node).toLowerCase().includes(term)) return [node];
    const children = filterCategories(node.children ?? [], term, searchText);
    return children.length ? [{ ...node, children }] : [];
  });
}
