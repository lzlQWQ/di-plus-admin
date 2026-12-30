import { computed } from 'vue';
import type { PackingKind, Plan } from '/@/api/business/stock/packing/packing-model';
import { canView, configs } from '/@/api/business/stock/stock-api';
import { sources } from '/@/constants/business/stock/packing/packing-const';
import { useReferenceFields } from '/@/components/business/design/reference-fields';

const kinds = Object.keys(sources) as PackingKind[];

export function documentModule(kind?: PackingKind) {
  return kind && kinds.includes(kind) && canView(kind, 'number') ? configs[kind].resource : undefined;
}

// 销售出库、成品入库、其他入库可能出现同号或同一数值主键，必须先区分来源类别。
export function usePackingDocuments(
  rows: () => readonly Plan[],
  enabled: () => boolean,
  view: 'list' | 'detail' = 'list'
) {
  const groups = kinds.map(kind => useReferenceFields<Plan>({
    source: () => documentModule(kind),
    label: sources[kind],
    slot: 'document',
    view,
    rows: () => rows().filter(row => row.kind === kind),
    id: row => row.kind === kind ? row.documentId : undefined,
    enabled: () => enabled() && rows().some(row => row.kind === kind),
  }));
  return computed(() => groups.flatMap(group => group.columns.value));
}
