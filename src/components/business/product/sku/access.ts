import { canQueryItem } from '/@/api/business/product/item/item-stage';
import { amounts, barcodeDetails, barcodeFields, dimensions, filters, labels, periods, type SkuAction, type SkuField, type SkuInput, type SkuModule, type SkuOption } from '/@/api/business/product/sku-model';
import { displayDecimal } from '/@/lib/decimal';
import type { useUserStore } from '/@/store/modules/system/user';

type Rights = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'permissionsReady' | 'canViewField' | 'canEditField'>;
const alias: Partial<Record<SkuField, SkuField>> = { itemCode: 'itemId', colorName: 'itemColorId', sizeName: 'itemSizeId', brandName: 'itemBrandId' };
const source: Partial<Record<SkuField, string>> = { itemId: 'code', itemName: 'name', itemColorId: 'colors', itemSizeId: 'sizes', itemBrandId: 'brands' };
export const actions = { enable: '启用', disable: '停用', approve: '审核', revoke: '反审核' };
const prices = [...amounts, ...periods];
const barcodes = [...barcodeFields, ...dimensions] as const;

export function skuAccess(module: SkuModule, user: Rights) {
  const price = module === 'productPrice';
  const prefix = price ? 'product:price:' : 'product:barcode:';
  const can = (action: string) => user.permissionsReady && user.hasPermission(prefix + action)
    && canQueryItem(user) && user.canViewField('productItem', 'skus');
  function fieldVisible(key: SkuField) {
    const field = alias[key] ?? key;
    if (!user.canViewField(module, field)) return false;
    const related = source[field];
    if (related && !user.canViewField('productItem', related)) return false;
    if (field === 'itemBrandId' && (!user.hasPermission('product:brand:query') || !user.canViewField('productBrand', 'name'))) return false;
    if (price && (field === 'barcodeApprovedFlag' || barcodeFields.some((key) => key === field))) {
      return user.hasPermission('product:barcode:query') && user.canViewField('productBarcode', field);
    }
    return true;
  }
  const view = (key: SkuField) => can('query') && fieldVisible(key);
  // 仅用于单据已保存的规格快照。实时查询、选择和写入仍由 view 与 can 核对款类范围。
  const snapshot = (key: SkuField) => user.permissionsReady && user.hasPermission(prefix + 'query') &&
    user.hasPermission('product:item:query') && user.canViewField('productItem', 'skus') && fieldVisible(key);
  function write(field: SkuField, creating: boolean) {
    return can(creating ? 'add' : 'update') && view(field) && user.canEditField(module + (creating ? 'Create' : ''), field);
  }
  function missing() {
    if (price) {
      const required = ['itemId', 'itemColorId', 'itemSizeId'] as const;
      return [...required.filter((key) => !view(key)).map((key) => labels[key] + '查看'), ...(amounts.some((key) => write(key, true)) ? [] : ['至少一项价格填写'])];
    }
    const required = ['itemId', 'itemColorId', 'itemSizeId', 'barcode'] as const;
    return required.filter((key) => !write(key, true)).map((key) => labels[key]);
  }
  function locked(row: SkuOption) {
    if (!view('itemId') || !row.itemId) return '缺少款号查看权限';
    if (!view('itemColorId') || !view('itemSizeId')) return '缺少款色或款码查看权限';
    if (row.subItemCode && !view('subItemCode')) return '缺少子款号查看权限';
    if (!price && (!view('barcodeApprovedFlag') || typeof row.barcodeApprovedFlag !== 'boolean')) return '无法核对条码审核状态';
    if (!price && row.barcodeApprovedFlag) return '条码已审核，反审核后才能修改条码资料';
    if (!view('priceApprovedFlag') || typeof row.priceApprovedFlag !== 'boolean') return '无法核对价格审核状态';
    if (row.priceApprovedFlag) return '价格已审核，反审核后才能修改';
    if (!price && (!view('disabledFlag') || row.disabledFlag !== true)) return '仅停用的规格允许修改条码和组合';
    return '';
  }
  function allowed(action: SkuAction) {
    if (!view('itemId') || !view('itemColorId') || !view('itemSizeId')) return false;
    if (action === 'approve' || action === 'revoke') {
      if (!price) return can(action) && view('barcode') && view('barcodeApprovedFlag') && user.canEditField(module, 'barcodeApprovedFlag');
      return can(action) && view('priceApprovedFlag') && user.canEditField(module, 'priceApprovedFlag') && prices.every(view);
    }
    return !price && can('status') && view('disabledFlag') && user.canEditField(module, 'disabledFlag');
  }
  function eligible(row: SkuOption, action: SkuAction) {
    if (!row.itemId || !allowed(action) || (row.subItemCode && !view('subItemCode'))) return false;
    if (action === 'approve' || action === 'revoke') return (price ? row.priceApprovedFlag : row.barcodeApprovedFlag) === (action === 'revoke');
    return row.disabledFlag === (action === 'enable');
  }
  const label = (row: SkuOption) => [...filters, ...barcodeDetails].filter(view).map((field) => row[field]).filter(Boolean).join(' · ') || '规格';
  return { can, price, prefix, view, snapshot, write, missing, locked, allowed, eligible, label };
}

// 只允许替换获授权的维度，避免组合选择间接覆盖只读字段。
export function canChoose(option: SkuOption, old: SkuOption | undefined, write: (field: SkuField) => boolean) {
  if (!option.itemId || !option.itemColorId || !option.itemSizeId || (old && option.itemId !== old.itemId)) return false;
  return dimensions.every((field) => (option[field] ?? null) === (old?.[field] ?? null) || write(field));
}

export function changes(price: boolean, draft: SkuOption, old: SkuOption | undefined, write: (field: SkuField) => boolean) {
  const result: SkuInput = {};
  const fields = price ? prices : barcodes;
  for (const field of fields) {
    if (!write(field)) continue;
    const normalize = (value: string | null | undefined) => {
      const text = value?.trim();
      if (!text) return null;
      return amounts.some((key) => key === field) ? displayDecimal(text) : text;
    };
    const current = normalize(draft[field]);
    if (current !== normalize(old?.[field])) Object.assign(result, { [field]: current });
  }
  return result;
}

export function invalidPrice(draft: SkuOption, write: (field: SkuField) => boolean, verifyTotal: boolean) {
  for (const field of amounts) {
    const value = draft[field];
    if (write(field) && value && !/^\d{1,14}(?:\.\d{1,4})?$/.test(displayDecimal(value))) return labels[field] + '须为非负数，最多 14 位整数和 4 位小数';
  }
  if (verifyTotal && !amounts.some((key) => draft[key] != null && draft[key] !== '')) return '请至少填写一项价格';
  if (draft.effectiveFrom && draft.effectiveTo && draft.effectiveFrom > draft.effectiveTo && periods.some(write)) return '失效日期不能早于生效日期';
}
