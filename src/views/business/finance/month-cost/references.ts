import { computed } from 'vue';
import type { Book, CostRow } from '/@/api/business/finance/month-cost/month-cost-model';
import { useFinanceColumns } from '/@/components/business/finance/reference-columns';
import { useUserStore } from '/@/store/modules/system/user';

const sources = [
  { source: 'productItem', label: '款号' },
  { source: 'productBarcode', label: '条码' },
  { source: 'materialItem', label: '面料' },
  { source: 'materialAccessory', label: '辅料' },
] as const;
type Source = typeof sources[number]['source'];

export function costReference(row: CostRow, book: Book | undefined, source: Source) {
  if (!row.itemCode) return;
  if (book === 'finished') {
    if (source === 'productItem') return row.styleId;
    if (source === 'productBarcode') return row.skuId;
  }
  if (book === 'material') {
    if (source === 'materialItem' && row.accessoryFlag === false) return row.materialId;
    if (source === 'materialAccessory' && row.accessoryFlag === true) return row.materialId;
  }
}

export function useCostReferences(
  rows: () => readonly CostRow[],
  book: () => Book | undefined,
  visible: () => boolean,
  view: 'list' | 'detail'
) {
  const user = useUserStore();
  const can = (source: Source) => {
    if (!visible() || !user.hasPermission('finance:monthCost:query') || !user.canViewField('financeMonthCost', 'itemCode')) return false;
    if (source === 'productItem' || source === 'productBarcode') {
      return book() === 'finished' && user.hasPermission('stock:month:query') && user.canViewField('stockMonth', 'itemCode')
        && user.hasPermission('product:item:query') && ['code', 'name'].every((field) => user.canViewField('productItem', field))
        && (source === 'productItem' || (user.hasPermission('product:barcode:query') && user.canViewField('productItem', 'skus')
          && user.canViewField('stockMonth', 'skuId')));
    }
    const query = source === 'materialItem' ? 'material:item:query' : 'material:accessory:query';
    return book() === 'material' && user.hasPermission('stock:materialMonth:query')
      && ['itemCode', 'category'].every((key) => user.canViewField('stockMaterialMonth', key))
      && user.hasPermission('supply:inbound:inventory') && user.canViewField('supplyInbound', 'materialId')
      && user.hasPermission(query) && ['code', 'name'].every((field) => user.canViewField(source, field));
  };
  const projections = sources.map(({ source, label }) => {
    const id = (row: CostRow) => costReference(row, book(), source);
    const selected = computed(() => can(source) ? rows().filter((row) => id(row)) : []);
    return useFinanceColumns<CostRow>({
      source, label, view, slot: source, id,
      rows: () => selected.value, enabled: () => selected.value.length > 0,
    });
  });
  return computed(() => projections.flatMap((item) => item.value));
}
