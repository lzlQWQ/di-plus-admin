import { computed } from 'vue';
import { useReferenceFields, type ReferenceColumn } from '/@/components/business/design/reference-fields';
import { processText, type IncomingRow } from '/@/api/business/stock/incoming/incoming-model';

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
  // 专用工序是一对多关联。仅拆出同张单上已获完整授权的键，批量读取同一档案的扩展列。
  const enabled = () => shown('incomingProcessIds') && view('incomingProcessIds');
  const ids = (row: IncomingRow) => processText(row) ? row.incomingProcessIds ?? [] : [];
  const processes = useReferenceFields<string>({
    source: 'processIncoming',
    slot: 'incomingProcessIds',
    label: '来料加工工序',
    rows: () => rows().flatMap(ids),
    id: (id) => id,
    refreshKey: rows,
    enabled,
  });
  const processColumns = computed(() => processes.columns.value.map((field): ReferenceColumn<IncomingRow> => {
    const value = (row: IncomingRow) => {
      if (!enabled()) return '';
      return ids(row).flatMap((id) => {
        const text = field.headerValue(id);
        return text ? [row.incomingProcessLabels![id] + ' · ' + text] : [];
      }).join('、');
    };
    return { ...field, headerValue: value, companyDisplay: (row) => value(row) || '—' };
  }));
  return computed(() => [...groups.flatMap(group => group.columns.value), ...processColumns.value]);
}
