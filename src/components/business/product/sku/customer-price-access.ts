import { canQueryItem } from '/@/api/business/product/item/item-stage';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { CustomerPrice, PriceAction, PriceDraft, PriceEdit, PriceKind } from '/@/api/business/product/price/customer-price-api';
import { periods } from '/@/api/business/product/sku-model';
import { displayDecimal } from '/@/lib/decimal';
import type { useUserStore } from '/@/store/modules/system/user';

type Rights = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'permissionsReady' | 'canViewField' | 'canEditField'>;
const prefix = 'product:customerPrice:';
const resource = 'productCustomerPrice';
export const skuFields = ['itemCode', 'itemName', 'subItemCode', 'colorName', 'sizeName', 'brandName', 'barcode'] as const;
export const editableFields = ['po', 'price', ...periods, 'remark'] as const;
export const labels = {
  itemId: '款号', skuId: '货品规格', itemCode: '款号', itemName: '款名', subItemCode: '子款号', colorName: '款色',
  sizeName: '款码', brandName: '品牌', barcode: '条码', customerId: '客户', customerName: '客户', priceType: '价格类型',
  po: '销售 PO', price: '单价（元）', approvedFlag: '审核状态', approveTime: '审核时间', source: '取价来源', effectiveFrom: '生效日期', effectiveTo: '失效日期（含）', remark: '备注',
  createTime: '创建时间', updateTime: '更新时间',
};
export type PriceField = keyof typeof labels;
export const kindNames = { customer: '客户授权价', tier: '等级价' };
export const actions = { approve: '审核', revoke: '反审核' };

export function validSkuVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}

export function canQueryCustomerPrice(user: Rights, kind?: PriceKind) {
  if (!user.permissionsReady || !canQueryItem(user) || ![prefix + 'query', 'product:price:query', 'customer:archive:query']
    .every((key) => user.hasPermission(key)) || !user.canViewField('productItem', 'skus')) return false;
  const customer = user.canViewField(resource, 'customerId') && user.canViewField('customer', 'name');
  const tier = user.canViewField(resource, 'priceType') && user.canViewField('customer', 'priceType');
  return kind === 'customer' ? customer : kind === 'tier' ? tier : customer || tier;
}

export function customerPriceAccess(kind: PriceKind, user: Rights) {
  const target = kind === 'customer' ? 'customerId' : 'priceType';
  const can = (action: string) => canQueryCustomerPrice(user, kind) && user.hasPermission(prefix + action);
  function view(key: PriceField) {
    if (key === 'po') return kind === 'customer' && can('query') && user.hasPermission('sales:order:query') && user.canViewField('salesOrder', 'lines') && user.canViewField('salesOrder', 'po');
    const field = key === 'itemCode' ? 'itemId' : key === 'customerName' ? 'customerId' : key;
    if (!can('query') || !user.canViewField(resource, field)) return false;
    switch (field) {
      case 'customerId': return user.canViewField('customer', 'name');
      case 'priceType': return user.canViewField('customer', 'priceType');
      case 'itemId': return user.canViewField('productPrice', 'itemId') && user.canViewField('productItem', 'code');
      case 'itemName': return user.canViewField('productItem', 'name') && user.canViewField('productPrice', 'itemName');
      case 'colorName': return user.canViewField('productPrice', 'itemColorId') && user.canViewField('productItem', 'colors');
      case 'sizeName': return user.canViewField('productPrice', 'itemSizeId') && user.canViewField('productItem', 'sizes');
      case 'brandName': return user.hasPermission('product:brand:query') && user.canViewField('productBrand', 'name') &&
        user.canViewField('productPrice', 'itemBrandId') && user.canViewField('productItem', 'brands');
      case 'barcode':
      case 'subItemCode': return user.hasPermission('product:barcode:query') && user.canViewField('productPrice', field) && user.canViewField('productBarcode', field);
      default: return true;
    }
  }
  function write(field: PriceField, creating: boolean) {
    if (field === 'po') return can(creating ? 'add' : 'update') && view(field)
      && ['lines', 'po'].every((key) => user.canEditField(creating ? 'salesOrderCreate' : 'salesOrder', key));
    if (!editableFields.some((key) => key === field) && !(creating && (field === 'skuId' || field === target))) return false;
    if (!creating && periods.some((key) => key === field) && !periods.every(view)) return false;
    return can(creating ? 'add' : 'update') && view(field) && user.canEditField(resource + (creating ? 'Create' : ''), field);
  }
  const dimensions = ['itemCode', 'colorName', 'sizeName'] as const;
  function missing() {
    const required = ['skuId', target, 'price'] as const;
    return [...required.filter((key) => !write(key, true)).map((key) => labels[key]),
      ...dimensions.filter((key) => !view(key)).map((key) => labels[key] + '查看')];
  }
  function locked(row: CustomerPrice) {
    if (!view('skuId') || !dimensions.every(view)) return '缺少货品规格或款色码的查看权限';
    if (!view('approvedFlag') || typeof row.approvedFlag !== 'boolean') return '无法核对审核状态';
    if (row.approvedFlag) return '价格已审核，反审核后才能修改';
    return '';
  }
  const allowed = (action: PriceAction) => can(action) && view('approvedFlag') && view('skuId') && view(target) && view('price') && periods.every(view) && dimensions.every(view);
  const eligible = (row: CustomerPrice, action: PriceAction) => allowed(action) && row.approvedFlag === (action === 'revoke');
  function label(row: CustomerPrice) {
    const keys = [kind === 'customer' ? 'customerName' : 'priceType', 'po', ...dimensions, 'brandName', 'price'] as const;
    return keys.filter(view).map((key) => key === 'price' ? displayDecimal(row.price) : row[key]).filter(Boolean).join(' · ') || kindNames[kind];
  }
  return { prefix, can, view, write, missing, locked, allowed, eligible, label, target } as const;
}

// 更新只提交真正改过、允许编辑的字段。日期清空显式传 null，未修改的值不传。
export function priceChanges(draft: PriceDraft, old: PriceDraft | undefined, write: (key: PriceField) => boolean) {
  const patch: PriceEdit = {};
  for (const key of editableFields) {
    if (!write(key)) continue;
    const normalize = (value?: string | null) => {
      if (value == null || String(value).trim() === '') return null;
      return key === 'price' ? displayDecimal(value) : String(value).trim();
    };
    const value = normalize(draft[key]);
    if (value !== normalize(old?.[key])) patch[key] = value;
  }
  return patch;
}

export function priceIssue(patch: PriceEdit, draft: PriceDraft, creating: boolean) {
  if (patch.po && patch.po.length > 100) return '销售 PO 最多 100 字';
  if ((creating || 'price' in patch) && (!patch.price || !/^\d{1,14}(?:\.\d{1,4})?$/.test(patch.price))) {
    return '请填写非负价格，最多 14 位整数和 4 位小数';
  }
  if (periods.some((key) => key in patch) && draft.effectiveFrom && draft.effectiveTo && draft.effectiveFrom > draft.effectiveTo) {
    return '失效日期不能早于生效日期';
  }
}

// 候选和定价列表共用，撤下已被个人设置或字段授权隐藏的表头条件。
export function dropHiddenPriceHeaders(query: HeaderQuery, columns: readonly { dataIndex: string }[]) {
  const keys = new Set(columns.map((column) => column.dataIndex));
  const filters = query.headerFilters?.filter((entry) => keys.has(entry.field));
  const clearSort = query.headerSort && !keys.has(query.headerSort.field);
  if (!clearSort && filters?.length === query.headerFilters?.length) return false;
  query.headerFilters = filters;
  if (clearSort) query.headerSort = undefined;
  return true;
}
