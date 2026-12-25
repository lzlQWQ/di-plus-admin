import { getRequest } from '/@/lib/axios';
import type { Module } from './modules';

// 只用于原接口整树加载的档案。限定在已可见节点内匹配，保留命中项的父路径。
export async function filterTree<T extends { id?: unknown; children?: T[] }>(resource: Module, rows: T[], extensionFilter?: string) {
  if (!extensionFilter) return rows;
  const ids: string[] = [];
  function visit(nodes: T[]) {
    for (const row of nodes) {
      if (row.id) ids.push(String(row.id));
      if (row.children) visit(row.children);
    }
  }
  visit(rows);
  const matched = new Set<string>();
  for (let i = 0; i < ids.length; i += 120) {
    const { data } = (await getRequest('/admin/pageFields/' + resource + '/page', {
      ids: ids.slice(i, i + 120).join(','),
      size: 120,
      extensionFilter,
    })) as unknown as { data: { rows: { id: string }[] } };
    data.rows.forEach((r) => matched.add(String(r.id)));
  }
  function prune(nodes: T[]): T[] {
    return nodes.flatMap((row) => {
      const children = row.children ? prune(row.children) : undefined;
      return children?.length || matched.has(String(row.id)) ? [{ ...row, children }] : [];
    });
  }
  return prune(rows);
}
