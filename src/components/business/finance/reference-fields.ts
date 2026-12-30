import { computed } from 'vue';
import type { ReferenceOptions } from '/@/components/business/design/reference-fields';
import { useFinanceColumns } from './reference-columns';
import { originNames } from '/@/api/business/finance/finance-model';
import type { Id } from '/@/types/id';

type Definition = { source: string; label: string };

/** 一页可混合多个单种。即使两张表的主键相同，也不能显示彼此的数据。 */
export function useTypedReferences<Row>(
  definitions: Record<string, Definition>,
  options: Omit<ReferenceOptions<Row>, 'source' | 'label'> & { type: (row: Row) => string | undefined; allowed: (row: Row) => boolean }
) {
  // 已选明细可能有几百行，每次变化只扫描一遍，避免对每个支持的单种都过滤整个列表。
  const groups = computed(() => {
    const result = new Map<string, Row[]>();
    if (options.enabled()) {
      for (const row of options.rows()) {
        const type = options.type(row);
        if (!type || !Object.hasOwn(definitions, type) || !options.allowed(row)) continue;
        const group = result.get(type);
        if (group) group.push(row);
        else result.set(type, [row]);
      }
    }
    return result;
  });
  const fields = Object.entries(definitions).map(([type, definition]) => {
    return useFinanceColumns<Row>({
      ...definition,
      slot: options.slot + definition.source,
      view: options.view,
      enabled: () => groups.value.has(type),
      rows: () => groups.value.get(type) ?? [],
      id: (row) => options.type(row) === type && options.allowed(row) ? options.id(row) : undefined,
    });
  });
  return computed(() => fields.flatMap((group) => group.value));
}

export const financeOrigins = {
  SALE: 'stockSale',
  SALE_RETURN: 'stockSalereturn',
  SUPPLY: 'supplySettlement',
  COOP: 'cooperationSettle',
  FABRIC_PURCHASE: 'fabricPurchase',
  ACCESSORY_PURCHASE: 'accessoryPurchase',
  BUY: 'cooperationBuy',
  PROCESS: 'cooperationProcess',
  MATERIAL: 'cooperationMaterial',
  payableexpense: 'financePayableexpense',
  receivablestatement: 'financeReceivablestatement',
  receivableopening: 'financeReceivableopening',
  receivableadjust: 'financeReceivableadjust',
  receivableexpense: 'financeReceivableexpense',
  payablestatement: 'financePayablestatement',
  payableopening: 'financePayableopening',
  payableadjust: 'financePayableadjust',
} as const;

type OriginRow = { sourceType?: string; sourceId?: Id; sourceDocumentId?: Id };

export function financeOrigin(type?: string) {
  return type && Object.hasOwn(financeOrigins, type)
    ? financeOrigins[type as keyof typeof financeOrigins]
    : undefined;
}

export function financeOriginId(row: OriginRow) {
  if (!row.sourceId || !financeOrigin(row.sourceType)) return undefined;
  switch (row.sourceType) {
    case 'SALE':
    case 'SALE_RETURN':
    case 'COOP':
      return row.sourceDocumentId;
    default:
      return row.sourceId;
  }
}

export function useFinanceOrigins<Row extends OriginRow>(
  rows: () => readonly Row[],
  enabled: () => boolean,
  allowed: (row: Row) => boolean,
  view: 'detail' | 'list' = 'list'
) {
  return useTypedReferences<Row>(
    Object.fromEntries(Object.entries(financeOrigins).map(([type, source]) => [type, { source, label: originNames[type] ?? '来源单据' }])),
    { rows, enabled, allowed, view, type: (row) => row.sourceType, id: financeOriginId, slot: 'origin' }
  );
}
