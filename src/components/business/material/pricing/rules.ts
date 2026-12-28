import Decimal from 'decimal.js';
import { sameVariant, type VariantOption } from '/@/components/business/order/components/variant-match';
import type { useUserStore } from '/@/store/modules/system/user';
import type { Line, Order, SheetRow } from '/@/api/business/order/order-api';
import type { PricingInput, PricingPatch, MaterialPricingVO, MatchQuery } from '/@/api/business/material/pricing/pricing-model';
import { decimalKeys, pricingLabels, pricingSourceKeys } from '/@/constants/business/material/pricing/pricing-const';
import { displayDecimal } from '/@/lib/decimal';

export const resource = 'materialPricing';
type Access = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'>;
export function pricingAccess(user: Access) {
  const can = (op: string) => user.permissionsReady && user.hasPermission('material:pricing:' + op);
  const material = (accessory = false) =>
    user.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query') &&
    ['code', 'name'].every((k) => user.canViewField(accessory ? 'materialAccessory' : 'materialItem', k));
  const supplier = () => user.hasPermission('partner:supplier:query') && user.canViewField('partnerSupplier', 'name');
  const currency = () => user.hasPermission('basic:currency:query') && user.canViewField('basicCurrency', 'name');
  function view(field: string) {
    const key = pricingSourceKeys[field] || field;
    return (
      can('query') &&
      user.canViewField(resource, key) &&
      (key !== 'materialId' || material() || material(true)) &&
      (key !== 'supplierId' || supplier()) &&
      (key !== 'currencyId' || currency())
    );
  }
  function write(key: keyof PricingInput, row: Partial<MaterialPricingVO>) {
    return (
      (row.id ? row.status === 'DRAFT' && view('status') && can('update') : can('add')) &&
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
  return { can, view, write, material, match, history };
}
export const inputKeys = Object.keys(pricingLabels) as (keyof PricingInput)[];
export function pricingPatch(row: PricingInput, initial: PricingInput, allowed: (key: keyof PricingInput) => boolean) {
  const patch: PricingPatch = {};
  for (const key of inputKeys) {
    if (!allowed(key)) continue;
    const normalized = (value?: string | null) =>
      value == null || value === '' ? null : decimalKeys.includes(key) ? displayDecimal(value) : String(value).trim() || null;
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
  return { materialId, supplierId, currencyId, spec, colorCode, unitName, quantity: minQty && new Quantity(minQty).gt(0) ? minQty : '1', date };
}
export function canChangePrice(line: Line, adjust: boolean) {
  return !line.id || adjust;
}
