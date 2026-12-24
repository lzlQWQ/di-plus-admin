import type { ProductCategoryVO } from '/@/api/business/product/category/category-model';
import type { Id } from '/@/types/id';

export interface CategoryNode extends ProductCategoryVO {
  key: Id;
  value: Id;
  title: string;
  children?: CategoryNode[];
}

// 分类平铺结果已经过行级过滤。缺少父节点的记录作为可见根项，保持服务端同级排序。
export function buildTree(rows: ProductCategoryVO[], label: (row: ProductCategoryVO) => string, parentVisible: boolean, excludeId?: Id) {
  const nodes = new Map<Id, CategoryNode>();
  for (const row of rows) nodes.set(row.id, { ...row, key: row.id, value: row.id, title: label(row) });
  const roots: CategoryNode[] = [];
  for (const node of nodes.values()) {
    // 移动分类时排除当前节点；其可见后代仍挂在该节点下，不会出现在根列表。
    if (node.id === excludeId) continue;
    const parent = parentVisible && node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) (parent.children ??= []).push(node);
    else roots.push(node);
  }
  return roots;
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
