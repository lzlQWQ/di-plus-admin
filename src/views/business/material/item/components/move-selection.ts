import type { MaterialItemVO, MaterialTarget } from '/@/api/business/material/item/item-model';
import type { Id } from '/@/types/id';

// 批改接口只返回成功标记。重查后的选区可能因分类筛选、排序或撤权发生变化，禁止默默改成另一个批次。
export function matchesMovedSelection(
  previous: readonly MaterialTarget[],
  selected: readonly Pick<MaterialItemVO, 'id' | 'version' | 'categoryId' | 'changeState' | 'mergedIntoId'>[],
  categoryId: Id
) {
  if (!previous.length || previous.length !== selected.length) return false;
  const versions = new Map(previous.map(({ id, version }) => [id, version]));
  for (const row of selected) {
    const version = versions.get(row.id);
    if (version == null || !Number.isSafeInteger(row.version) || row.version < version ||
      row.categoryId !== categoryId || row.changeState === 'PENDING' || row.mergedIntoId != null) return false;
    versions.delete(row.id);
  }
  return versions.size === 0;
}
