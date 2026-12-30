import { computed } from 'vue';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';
import type { Category, ReportKind, StockRow, StockVariant } from '/@/api/business/stock/stock-report-api';
import { skuAccess } from '/@/components/business/product/sku/access';
import { isSkuField, reportConfig, reportFields, type ReportField } from './report-fields';

const finishedFields = new Set([...reportFields('finished', 'main'), ...reportFields('finished', 'events'), 'category']);
const balanceDerived = new Set([
  'balance',
  'reserved',
  'opening',
  'inbound',
  'outbound',
  'closing',
  'delta',
  'runningBalance',
  'lastInboundTime',
  'lastOutboundTime',
  'ageDays',
  'actionName',
  'eventTime',
]);

/** 台账、汇总和月报共享货品规格来源校验，不能从面辅料的权限反推成品子款。 */
export function useStockVariantAccess() {
  const user = useUserStore();
  const sku = skuAccess('productBarcode', user);
  const readable = computed(() => user.canViewField('productItem', 'name') && sku.view('itemId') && sku.view('itemColorId') && sku.view('itemSizeId'));
  return (key: keyof StockVariant) => readable.value && user.canViewField('stockFinished', key) && sku.view(key);
}

/** 与 StockReportSources 一致，跨商品类别的列只显示有授权来源的维度。具体记录和单元格由服务端再次裁剪。 */
export function useReportAccess(kind: ReportKind) {
  const user = useUserStore();
  const seeVariant = useStockVariantAccess();
  const dedicated = kind === 'tool' || kind === 'consume';
  const see = (resource: string, ...keys: string[]) => keys.every((key) => user.canViewField(resource, key));
  const reference = (permission: string, resource: string, ...keys: string[]) => user.hasPermission(permission + ':query') && see(resource, ...keys);
  const permitted = computed(() => user.permissionsReady && user.hasPermission('stock:' + kind + ':query'));
  const categories = computed<Category[]>(() => {
    const choices: Category[] = [];
    if (dedicated) {
      if (
        reference('material:category', 'materialCategory', 'kindId') &&
        reference('material:accessory', 'materialAccessory', 'code', 'name', 'categoryId') &&
        user.hasPermission('supply:inbound:inventory') &&
        see('supplyInbound', 'warehouseId', 'materialId', 'batch')
      ) choices.push('辅料');
      return choices;
    }
    if (
      (kind !== 'warning' || see('stockSafety', 'styleId')) &&
      reference('product:item', 'productItem', 'code', 'name') &&
      (kind === 'finished' || reference('stock:finished', 'stockFinished', 'warehouseName', 'itemCode', 'itemName', 'batch'))
    )
      choices.push('成品');
    if (
      kind !== 'finished' &&
      (kind !== 'warning' || see('stockSafety', 'materialId')) &&
      user.hasPermission('supply:inbound:inventory') &&
      see('supplyInbound', 'warehouseId', 'materialId', 'batch')
    ) {
      if (reference('material:item', 'materialItem', 'code', 'name')) choices.push('面料');
      if (reference('material:accessory', 'materialAccessory', 'code', 'name')) choices.push('辅料');
    }
    return choices;
  });
  const blockedReason = computed(() => {
    if (!reference('basic:warehouse', 'basicWarehouse', 'code', 'name')) return '请先申请仓库档案查询及编码、名称查看权限';
    if (kind === 'warning' && !reference('stock:safety', 'stockSafety', 'warehouseId', 'lines'))
      return '请先申请安全库存设置查询及仓库、明细查看权限';
    if (!categories.value.length)
      return kind === 'finished' ? '请先申请款号档案查询及编码、名称查看权限' : '没有可查看的商品来源，请核对商品档案与库存台账权限';
    return '';
  });
  const allowed = computed(() => permitted.value && !blockedReason.value);
  function sourceVisible(category: Category, key: ReportField) {
    const style = category === '成品';
    const source = style ? 'stockFinished' : 'supplyInbound';
    if (key === 'mpsNo') {
      return style && kind === 'finished' &&
        reference('mps:order', 'mpsOrder', 'number', 'productionId', 'lines', 'productionLineId', 'status') &&
        reference('order:productionorder', 'productionOrder', 'orderNo', 'status', 'adjustmentStatus', 'lines') &&
        see('productionOrderLine', 'itemId');
    }
    if (isSkuField(key)) return style && seeVariant(key);
    if (!style || kind !== 'finished') {
      if (balanceDerived.has(key) && !see(source, 'balance')) return false;
      if (['available', 'reserved', 'warningStatus'].includes(key) && !see(source, 'available')) return false;
    }
    if (style) {
      if (kind !== 'finished' && finishedFields.has(key) && !see(source, key)) return false;
      if (key === 'materialBarcode') return false;
      if (key === 'color' || key === 'size') return see('productItem', key + 's');
      if (key === 'ageDays') return see(source, 'lastInboundTime');
      return true;
    }
    const resource = category === '面料' ? 'materialItem' : 'materialAccessory';
    if (key === 'binName') return see(source, 'binId');
    if (key === 'materialBarcode') {
      return see(resource, 'barcodes', 'colors', 'specifications') && see(source, 'color', 'spec') &&
        see('stockSafety', 'materialBarcode', 'color', 'spec') && see('stockWarning', 'color', 'spec');
    }
    if (key === 'spec') return see(source, 'spec') && see(resource, 'specifications');
    if (key === 'color') return see(source, 'color') && see(resource, 'colors');
    if (key === 'unit') return see(source, 'unit') && see(resource, 'purchaseUnitId');
    return true;
  }
  const view = (key: ReportField, category?: Category): boolean => {
    if (!allowed.value || !see(reportConfig[kind].resource, key)) return false;
    if (dedicated && (isSkuField(key) || key === 'po' || key === 'size' || key === 'mpsNo')) return false;
    if (key === 'binName' && !reference('basic:location', 'basicLocation', 'code', 'name')) return false;
    if (key === 'reserved' && !(view('balance', category) && view('available', category))) return false;
    if (key === 'ageDays' && !view('lastInboundTime', category)) return false;
    if (kind === 'warning') {
      if (key === 'lowerQuantity' && !see('stockSafety', 'quantity')) return false;
      if (['upperQuantity', 'unit', 'color', 'spec'].includes(key) && !see('stockSafety', key)) return false;
      if (key === 'warningStatus' && !(view('available', category) && view('lowerQuantity', category) && view('upperQuantity', category)))
        return false;
    }
    return categories.value.some((c) => (!category || category === c) && sourceVisible(c, key));
  };
  return { permitted, allowed, blockedReason, categories, view: (key: ReportField) => view(key), sourceView: view };
}


/** 允许识别安全库存来源必须同时可见的预警字段。 */
export const safetyLinks = ['warehouseName', 'category', 'itemCode', 'itemName', 'lowerQuantity', 'upperQuantity'] as const;
/** 仓库与货位的可见键来自报表响应，名称只用于判断是否有可见来源，不用于匹配主档。 */
export function useStockLocations<Row extends StockRow>(
  rows: () => readonly Row[],
  shown: (key: 'warehouseName' | 'binName', row?: Row) => boolean,
  view: 'list' | 'detail' = 'list'
) {
  const warehouse = useReferenceFields<Row>({
    source: 'basicWarehouse', slot: 'warehouse', label: '仓库', view, rows,
    enabled: () => shown('warehouseName'),
    id: row => row.warehouseName && shown('warehouseName', row) ? row.warehouseId : undefined,
  });
  const location = useReferenceFields<Row>({
    source: 'basicLocation', slot: 'bin', label: '货位', view, rows,
    enabled: () => shown('binName'),
    id: row => row.binName && shown('binName', row) ? row.binId : undefined,
  });
  return computed(() => [...warehouse.columns.value, ...location.columns.value]);
}
