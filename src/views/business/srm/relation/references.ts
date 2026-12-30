import { computed } from 'vue';
import type { RelationChangeVO, RelationVO } from '/@/api/business/srm/relation/relation-model';
import { partyType, useCategoryGroup, usePartyReferences, useSrmReference } from '/@/components/business/srm/references';

type Row = RelationVO | RelationChangeVO;
export function useRelationReferences(options: {
  rows: () => readonly Row[];
  refreshKey?: () => unknown;
  changes: () => boolean;
  type: () => 'SUPPLIER' | 'FACTORY' | undefined;
  enabled: () => boolean;
  field: (key: string) => boolean;
  view: 'list' | 'detail';
}) {
  const visible = (key: string) => options.enabled() && options.field(key);
  const basis = { rows: options.rows, view: options.view, refreshKey: options.refreshKey };
  const party = usePartyReferences<Row>({
    ...basis, id: (row) => row.archiveId, type: () => partyType(options.type()), current: true,
    enabled: () => visible('archiveId'),
  });
  const categories = useCategoryGroup<Row>({
    ...basis, enabled: () => visible(options.changes() ? 'categoryIds' : 'categoryId'),
    ids: (row) => options.changes() ? ('categoryIds' in row ? row.categoryIds : undefined) : row.categoryId ? [row.categoryId] : [],
  });
  function linked(key: 'relationId' | 'replacementId', label: string) {
    return useSrmReference<Row>({
      ...basis, source: 'srmRelation', slot: key, label,
      enabled: () => options.changes() && visible(key),
      id: (row) => (row as RelationChangeVO)[key],
    });
  }
  const relation = linked('relationId', '原供货组合');
  const replacement = linked('replacementId', '替代供货组合');
  return computed(() => [...party.value, ...categories.value, ...relation.value, ...replacement.value]);
}
