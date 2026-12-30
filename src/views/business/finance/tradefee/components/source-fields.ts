import { computed } from 'vue';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';
import type { FeeSource } from '/@/api/business/finance/tradefee/tradefee-model';

export function canReadItemized() {
  const user = useUserStore();
  const fields = (resource: string, ...keys: string[]) => keys.every((key) => user.canViewField(resource, key));
  return fields('stockSale', 'date', 'unit') && fields('financeTradeFee', 'declarePrice', 'amount') &&
    user.hasPermission('basic:currency:query') && fields('basicCurrency', 'code', 'name', 'baseFlag', 'standardId', 'beginDate', 'endDate') &&
    user.hasPermission('customer:archive:query') && fields('customer', 'name');
}

/** 出库货品行和合票明细的 sourceLineId 不能用于读取单头字段。进口批次与车间任务也只用实际来源主键。 */
export function useTradeSources<Row extends Partial<Pick<FeeSource, 'sourceId' | 'customerId'>>>(
  rows: () => readonly Row[],
  kind: () => string,
  itemized: () => boolean,
  candidate: boolean,
  active: () => boolean,
  shown: (key: string) => boolean = () => true
) {
  const user = useUserStore();
  const fields = (resource: string, ...keys: string[]) => keys.every((key) => user.canViewField(resource, key));
  const fee = (...keys: string[]) => fields('financeTradeFee', ...keys);
  const visible = () => active() && user.permissionsReady && user.hasPermission('finance:tradefee:query') &&
    (!candidate || user.hasPermission('finance:tradefee:source')) && fee('kind', 'sourceId', 'sourceNumber', 'quantity');
  const sale = () => visible() && kind() === '出口发票' && (!itemized() || canReadItemized()) && fee('sourceLineId', 'goods', 'price') &&
    user.hasPermission('stock:sale:query') &&
    fields('stockSale', 'status', 'number', 'warehouseId', 'customerId', 'lines', 'quantity', 'price', 'lotId', 'skuId', 'styleId');
  const inbound = () => visible() && kind() === '进口费用' && fee('goods') &&
    ['supply:inbound:query', 'supply:inbound:inventory', 'basic:warehouse:query'].every((key) => user.hasPermission(key)) &&
    fields('basicWarehouse', 'code', 'name') && fields('supplyInbound', 'number', 'status', 'quantity', 'batch', 'warehouseId', 'materialId');
  const workshop = () => visible() && kind() === '费用申请' && user.hasPermission('quality:workshop:query') &&
    fields('qualityWorkshop', 'status', 'number', 'inspectionQty');
  const customer = () => sale() && itemized();
  const projections = [
    { source: 'stockSale', label: '销售出库', enabled: sale },
    { source: 'supplyInbound', label: '采购入库', enabled: inbound },
    { source: 'qualityWorkshop', label: '车间检验', enabled: workshop },
    { source: 'customer', label: '客户', enabled: customer },
  ].map(({ source, label, enabled: permitted }) => {
    const enabled = () => shown(source === 'customer' ? 'customerName' : 'sourceNumber') && permitted();
    const result = useReferenceFields<Row>({
      source, label, slot: source, enabled, rows,
      id: (row) => source === 'customer' ? row.customerId : row.sourceId,
    });
    return { enabled, result };
  });
  return computed(() => projections.flatMap(({ enabled, result }) =>
    !enabled() || result.loading.value || result.failed.value ? [] :
      result.columns.value.map((column) => ({ ...column, headerQuery: 'resize' as const }))
  ));
}
