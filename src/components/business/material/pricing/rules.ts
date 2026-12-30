import Decimal from 'decimal.js';
import type { MaterialCategoryVO } from '/@/api/business/material/category/category-model';
import type { Id } from '/@/types/id';
import { sameVariant, type VariantOption } from '/@/components/business/order/components/variant-match';
import type { useUserStore } from '/@/store/modules/system/user';
import type { Line, Order, SheetRow } from '/@/api/business/order/order-api';
import type {
  PricingSource,
  ReviewAction,
  PricingInput,
  PricingPatch,
  MaterialPricingVO,
  MatchQuery,
} from '/@/api/business/material/pricing/pricing-model';
import { decimalKeys, pricingLabels, pricingSourceKeys, pricingSources } from '/@/constants/business/material/pricing/pricing-const';
import { displayDecimal } from '/@/lib/decimal';

export const resource = 'materialPricing';
type Access = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'>;
export function pricingAccess(user: Access) {
  const can = (op: string) => user.permissionsReady && user.hasPermission('material:pricing:' + op);
  const material = (accessory = false) =>
    user.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query') &&
    ['code', 'name'].every((k) => user.canViewField(accessory ? 'materialAccessory' : 'materialItem', k));
  const category = (accessory = false) =>
    material(accessory) &&
    user.hasPermission('material:category:query') &&
    user.canViewField(accessory ? 'materialAccessory' : 'materialItem', 'categoryId') &&
    ['name', 'parentId', 'disabledFlag'].every((k) => user.canViewField('materialCategory', k));
  const supplier = () => user.hasPermission('partner:supplier:query') && user.canViewField('partnerSupplier', 'name');
  const currency = () => user.hasPermission('basic:currency:query') && user.canViewField('basicCurrency', 'name');
  function view(field: string) {
    const key = pricingSourceKeys[field] || field;
    return (
      can('query') &&
      user.canViewField(resource, key) &&
      (key !== 'materialId' || material() || material(true)) &&
      (key !== 'categoryId' || category() || category(true)) &&
      (key !== 'supplierId' || supplier()) &&
      (key !== 'currencyId' || currency())
    );
  }
  function write(key: keyof PricingInput, row: Partial<MaterialPricingVO>) {
    return (
      (row.id ? row.status === 'DRAFT' && view('status') && can('update') : can('add')) &&
      !(row.purchaseDraft && (key === 'supplierId' || key === 'materialId')) &&
      (!row.id || key !== 'price' || can('adjust')) &&
      view(key) &&
      user.canEditField(resource + (row.id ? '' : 'Create'), key)
    );
  }
  function match(price: boolean, accessory: boolean) {
    return (
      material(accessory) &&
      [
        'materialId',
        'unitName',
        'spec',
        'colorCode',
        'minQty',
        'validFrom',
        'validTo',
        'status',
        ...(price ? ['supplierId', 'currencyId', 'price'] : ['lossRate']),
      ].every(view)
    );
  }
  function history(accessory: boolean) {
    const order = accessory ? 'accessoryPurchase' : 'fabricPurchase';
    return (
      can('history') &&
      material(accessory) &&
      ['materialId', 'unitName', 'spec', 'colorCode', 'supplierId', 'currencyId', 'price', 'orderNo', 'orderDate', 'quantity'].every(view) &&
      user.hasPermission('order:' + order.toLowerCase() + ':query') &&
      ['orderNo', 'lines', 'status', 'orderDate', 'partyId', 'currencyId'].every((k) => user.canViewField(order, k)) &&
      ['itemId', 'itemName', 'quantity', 'price', 'spec', 'colorCode', 'unitName'].every((k) => user.canViewField(order + 'Line', k))
    );
  }
  function canImport(kind: PricingSource) {
    const head = pricingSources[kind].resource;
    const bom = kind === 'PRODUCTION_ORDER';
    return (
      can('importPrice') &&
      can('add') &&
      (bom || material(kind.startsWith('ACCESSORY'))) &&
      (!kind.endsWith('PURCHASE') || can('history')) &&
      (['materialId', 'supplierId', 'currencyId', 'unitName', 'price', 'spec', 'colorCode', 'minQty', 'validFrom'] as const).every((k) =>
        write(k, {})
      ) &&
      ['validTo', 'status'].every(view) &&
      user.hasPermission('order:' + head.toLowerCase() + ':query') &&
      ['orderNo', 'currencyId', 'status', ...(bom ? ['productionBom'] : ['lines', 'partyId'])].every((k) => user.canViewField(head, k)) &&
      ['price', 'unitName', ...(bom ? ['materialId', 'specName', 'colorNumber'] : ['itemId', 'spec', 'colorCode'])].every((k) =>
        user.canViewField(head + (bom ? 'Bom' : 'Line'), k)
      )
    );
  }
  function canReview(row: MaterialPricingVO, action: ReviewAction | 'disable' | 'refreshColor') {
    if (!view('status')) return false;
    if (action === 'refreshColor')
      return (
        row.status === 'DRAFT' &&
        row.price != null &&
        !!row.colorCode &&
        row.accessoryFlag != null &&
        match(true, row.accessoryFlag) &&
        can('refreshColor') &&
        write('supplierColor', row) &&
        write('supplierColorCode', row)
      );
    if (action === 'disable') {
      // 只有服务端能核对被裁剪的数量上限、固定损耗等条件。缺失或过期的提示不能放行。
      if (!can('disable') || row.disableAllowed !== true) return false;
      return row.status === 'APPROVED' || row.status === 'FINANCED' || (row.status === 'DRAFT' && row.purchaseDraft === true);
    }
    return can(action) && !!row.reviewActions?.includes(action);
  }
  return { can, view, write, material, category, match, history, canImport, canReview };
}
/** 明确区分通用价和同规格、同色号的供方资料。仅显示当前授权可见的列。 */
export function supplierColorLabels(row: MaterialPricingVO, query: MatchQuery, view: (key: string) => boolean) {
  if (
    !query.supplierId ||
    !query.colorCode?.trim() ||
    !['supplierId', 'colorCode', 'spec'].every(view) ||
    row.supplierId !== query.supplierId ||
    row.colorCode !== query.colorCode.trim() ||
    (row.spec || '') !== (query.spec?.trim() || '')
  )
    return [];
  const labels: string[] = [];
  if (view('supplierColorCode') && row.supplierColorCode) labels.push(`供方色号 ${row.supplierColorCode}`);
  if (view('supplierColor') && row.supplierColor) labels.push(`供方颜色 ${row.supplierColor}`);
  return labels;
}
export function categoryOptions(rows: MaterialCategoryVO[], start?: Id | null) {
  const index = new Map(rows.map((item) => [item.id, item]));
  const result: { value: Id; label: string }[] = [];
  let current = start;
  while (current) {
    const row = index.get(current);
    if (!row?.name || row.disabledFlag || result.some((option) => option.value === row.id)) break;
    result.push({ value: row.id, label: row.name });
    current = row.parentId;
  }
  return result;
}
export const inputKeys = Object.keys(pricingLabels) as (keyof PricingInput)[];
export function pricingPatch(row: PricingInput, initial: PricingInput, allowed: (key: keyof PricingInput) => boolean) {
  const patch: PricingPatch = {};
  for (const key of inputKeys) {
    if (!allowed(key)) continue;
    const normalized = (value?: string | null) => {
      if (value == null || value === '') return null;
      if (key === 'colorCode') return value.trim() ? value : null;
      return decimalKeys.includes(key) ? displayDecimal(value) : String(value).trim() || null;
    };
    const value = normalized(row[key]);
    if (value !== normalized(initial[key])) patch[key] = value;
  }
  return patch;
}
export function purchaseMatch(order: Order, line: Line): MatchQuery {
  return {
    materialId: line.itemId,
    supplierId: order.partyId,
    currencyId: order.currencyId,
    spec: line.spec,
    colorCode: line.colorCode,
    unitName: line.unitName,
    quantity: line.quantity,
    date: order.orderDate,
  };
}
const Quantity = Decimal.clone({ precision: 56 });
export function colorNumber(value: string) {
  const start = value.endsWith(')') ? value.lastIndexOf('(') : value.endsWith('）') ? value.lastIndexOf('（') : -1;
  return start >= 0 && start < value.length - 2 ? value.slice(start + 1, -1).trim() : value;
}
export function lossMatch(order: Order, row: SheetRow, style?: { colors?: VariantOption[]; sizes?: VariantOption[] }): MatchQuery {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const lines =
    order.lines?.filter(
      (line) =>
        line.itemId &&
        line.itemId === row.itemId &&
        (!text(row.po) || row.po === line.po) &&
        sameVariant(text(row.styleColor), line.color || line.colorCode, style?.colors) &&
        sameVariant(text(row.styleSize), line.sizeName, style?.sizes)
    ) || [];
  return {
    materialId: row.materialId,
    singleQty: typeof row.quantity === 'number' ? String(row.quantity) : text(row.quantity) || undefined,
    spec: text(row.specName),
    colorCode: colorNumber(text(row.colorNumber)),
    unitName: text(row.unitName),
    date: order.orderDate,
    quantity:
      lines.length && lines.every((l) => l.quantity && new Quantity(l.quantity).gt(0))
        ? lines.reduce((total, line) => total.plus(line.quantity!), new Quantity(0)).toFixed()
        : undefined,
  };
}
export function ruleMatch(row: MaterialPricingVO, date: string): MatchQuery {
  const { materialId, supplierId, currencyId, spec, colorCode, unitName, minQty } = row;
  const quantity =
    row.maxQty ||
    (row.fixedLoss != null || row.categoryId ? new Quantity(minQty || '0').plus(1).toFixed() : minQty && new Quantity(minQty).gt(0) ? minQty : '1');
  return { materialId, supplierId, currencyId, spec, colorCode, unitName, quantity, date };
}
export function canChangePrice(line: Line, adjust: boolean) {
  return !line.id || adjust;
}
