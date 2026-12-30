import { computed } from 'vue';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import type { IncomingRow } from '/@/api/business/stock/incoming/incoming-model';

// 做板与上游单可能指向不同记录。客户款号、色号和尺码是业务快照，不用于推算档案键。
export const incomingReferences = [
  { field: 'boardNumber', key: 'boardId', source: 'stockIncoming', label: '做板单' },
  { field: 'sourceNumber', key: 'sourceId', source: 'stockIncoming', label: '来源单' },
  { field: 'customerName', key: 'customerId', source: 'customer', label: '客户' },
  { field: 'warehouseName', key: 'warehouseId', source: 'basicWarehouse', label: '保管仓库' },
  { field: 'processName', key: 'processId', source: 'processOutsource', label: '本厂工序' },
] as const;

type Reference = (typeof incomingReferences)[number];

export function useIncomingReferences(
  rows: () => readonly IncomingRow[],
  shown: (field: string) => boolean,
  view: (key: string) => boolean
) {
  const groups = incomingReferences.map((ref: Reference) => useReferenceFields<IncomingRow>({
    source: ref.source,
    slot: ref.key,
    label: ref.label,
    rows,
    id: row => row[ref.key],
    enabled: () => shown(ref.field) && view(ref.field) && view(ref.key),
  }));
  return computed(() => groups.flatMap(group => group.columns.value));
}
