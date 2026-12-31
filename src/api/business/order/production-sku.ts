import { canQueryItem, canReadItem } from '/@/api/business/product/item/item-stage';
import type { Item, Sku } from '/@/api/business/product/item/item-model';
import type { Line } from '/@/api/business/order/order-api';
import type { Id } from '/@/types/id';

interface Access {
  permissionsReady: boolean;
  hasPermission: (code: string) => boolean;
  canViewField: (resource: string, field: string) => boolean;
}

export interface OrderSkuOption {
  value: Id;
  label: string;
  barcode: string;
  version: number;
}

// 单据和报表共享来源授权。实际款号、品牌记录范围由服务端逐行裁剪。
export function canReadOrderSku(user: Access) {
  return user.permissionsReady && canQueryItem(user) && user.hasPermission('product:barcode:query') &&
    ['itemId', 'color', 'sizeName', 'skuId'].every(key => user.canViewField('productionOrderLine', key)) &&
    ['code', 'name', 'colors', 'sizes', 'skus'].every(key => user.canViewField('productItem', key)) &&
    ['itemId', 'itemColorId', 'itemSizeId', 'barcode'].every(key => user.canViewField('productBarcode', key));
}

// 已审条码由服务端通过两端真实行键读取，不加入订单选项和更新内容。
export function canReadSalesSku(user: Access) {
  return canReadOrderSku(user) && user.canViewField('productionOrder', 'status') &&
    user.hasPermission('sales:order:query') && ['lines', 'skuId'].every(key => user.canViewField('salesOrder', key));
}

// 输入已由生产配码解析到当前款色和款码关联主键，不用同名、第一项或订单号猜测 SKU。
export function orderSkuOptions(user: Access, item: Item, candidates: Sku[], brandId?: Id): OrderSkuOption[] {
  if (!canReadOrderSku(user) || !canReadItem(user, item) || !user.canViewField('productSku', 'disabledFlag')) return [];
  const brandVisible = !!brandId && user.canViewField('productionOrder', 'brandId') && user.hasPermission('product:brand:query') &&
    user.canViewField('productBarcode', 'itemBrandId') && user.canViewField('productItem', 'brands') && user.canViewField('productBrand', 'name');
  const sub = user.canViewField('productBarcode', 'subItemCode');
  const options: OrderSkuOption[] = [];
  for (const sku of candidates) {
    if (sku.itemId !== item.id || !sku.id || sku.disabledFlag !== false || !Number.isInteger(sku.version) ||
        sku.version < 0 || !sku.barcode?.trim() || (!sub && sku.subItemCode !== '')) continue;
    const brand = sku.itemBrandId && brandVisible ?
      item.brands?.find(row => row.id === sku.itemBrandId && row.brandId === brandId)?.brandName : undefined;
    if (sku.itemBrandId && !brand) continue;
    const label = [sku.barcode, brand, sub && sku.subItemCode].filter(Boolean).join(' · ');
    options.push({ value: sku.id, label, barcode: sku.barcode, version: sku.version });
  }
  return options;
}

export function orderSkuText(line: Line) {
  if (line.skuRecorded === false) return '未记录 SKU';
  return line.skuRecorded === true && line.skuId && line.skuBarcode ? line.skuBarcode : '—';
}

// 变更同时更新展示和版本。清空保持明细行的款号、色码、PO、数量和交期。
export function assignOrderSku(line: Line, selected?: OrderSkuOption) {
  line.skuId = selected?.value;
  line.skuVersion = selected?.version;
  line.skuBarcode = selected?.barcode;
  line.skuRecorded = !!selected;
}

export function orderSkuPatch(line: Line, before?: Line) {
  if ((line.skuId ?? null) === (before?.skuId ?? null) && (line.skuVersion ?? null) === (before?.skuVersion ?? null)) return;
  return { skuId: line.skuId ?? null, skuVersion: line.skuVersion ?? null };
}
