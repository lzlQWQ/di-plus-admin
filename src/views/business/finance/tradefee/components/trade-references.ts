import { computed } from 'vue';
import type { FeeRow, FeeSource } from '/@/api/business/finance/tradefee/tradefee-model';
import { useUserStore } from '/@/store/modules/system/user';
import { useFinanceColumns } from '/@/components/business/finance/reference-columns';
import { useTradeSources, canReadItemized } from './source-fields';

const tradeOrigins = {
  出口发票: { source: 'stockSale', label: '销售出库' },
  进口费用: { source: 'supplyInbound', label: '采购入库' },
  费用申请: { source: 'qualityWorkshop', label: '车间检验' },
} as const;

export function tradeOrigin(kind?: string) {
  return kind && Object.hasOwn(tradeOrigins, kind) ? tradeOrigins[kind as keyof typeof tradeOrigins] : undefined;
}

export function canReadExpense() {
  const user = useUserStore();
  return user.hasPermission('finance:payableexpense:query') && user.canViewField('financePayableexpense', 'number')
    && ['expenseId', 'expenseNumber'].every((key) => user.canViewField('financeTradeFee', key));
}

export function canReadTrade() {
  const user = useUserStore();
  return user.hasPermission('basic:trade:query') && ['tradeKind', 'name', 'price', 'unit'].every((key) => user.canViewField('basicTrade', key));
}

/** 跨单分行票没有统一来源主键，按明细中实际出现的出库单去重。 */
export function tradeSourceRows(row: FeeRow, kind: string, showItems: boolean): Partial<FeeSource>[] {
  if (row.kind !== kind || !tradeOrigin(kind) || !row.sourceNumber) return [];
  if (!row.itemized) return row.sourceId ? [row] : [];
  const lines = row.invoiceItems;
  if (kind !== '出口发票' || !showItems || !lines || lines.length < 2 || lines.some((line) => !line.sourceId || !line.sourceNumber)) return [];
  return [...new Map(lines.map((item) => [item.sourceId, item])).values()];
}

function useSourceRows(rows: () => FeeRow[], visible: () => boolean, kind: string) {
  const permitted = computed(() => visible() && kind === '出口发票' && canReadItemized());
  const sources = (row: FeeRow) => tradeSourceRows(row, kind, permitted.value);
  const items = computed(() => visible() ? rows().flatMap(sources) : []);
  const fields = useTradeSources<Partial<FeeSource>>(
    () => items.value, () => kind, () => false, false, () => visible() && !!items.value.length
  );
  return computed(() => fields.value.map((field) => {
    const display = (row: FeeRow) => {
      if (!visible() || !fields.value.includes(field)) return '—';
      const entries = sources(row);
      if (entries.length === 1) return field.companyDisplay(entries[0]);
      return entries.flatMap((entry) => {
        const value = field.headerValue(entry);
        return value ? [entry.sourceNumber + ' · ' + value] : [];
      }).join('、') || '—';
    };
    return { ...field, companyDisplay: display, headerValue: display };
  }));
}

export function useTradeListReferences(rows: () => FeeRow[], hasColumn: (key: string) => boolean) {
  const user = useUserStore();
  const view = (key: string) => user.canViewField('financeTradeFee', key);
  const sources = Object.keys(tradeOrigins).map((kind) => useSourceRows(rows, () => hasColumn('sourceNumber'), kind));
  const expenses = useFinanceColumns<FeeRow>({
    source: 'financePayableexpense', label: '异常费用', slot: 'expense', rows,
    id: (row) => row.expenseNumber ? row.expenseId : undefined,
    enabled: () => hasColumn('expenseNumber') && canReadExpense(),
  });
  function trade(name: 'feeName' | 'departurePortName' | 'arrivalPortName', key: 'feeId' | 'departurePortId' | 'arrivalPortId', label: string) {
    return useFinanceColumns<FeeRow>({
      source: 'basicTrade', slot: key, label, rows,
      id: (row) => row[name] ? row[key] : undefined,
      enabled: () => hasColumn(name) && view(key) && view('feeName') && view('feeId') && canReadTrade(),
    });
  }
  const fees = trade('feeName', 'feeId', '费用项目');
  const departures = trade('departurePortName', 'departurePortId', '起运港');
  const arrivals = trade('arrivalPortName', 'arrivalPortId', '到达港');
  return computed(() => ({
    sourceNumber: sources.flatMap((group) => group.value),
    expenseNumber: expenses.value,
    feeName: fees.value,
    departurePortName: departures.value,
    arrivalPortName: arrivals.value,
  }));
}
