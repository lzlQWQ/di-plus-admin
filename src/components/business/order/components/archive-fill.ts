import { displayDecimal } from '/@/lib/decimal';
import type { Item } from '/@/api/business/product/item/item-model';
import type { Order } from '/@/api/business/order/order-api';

export type Suggestion = { field: keyof Order; value: string; text: string; source: string };
export type FillRow = Suggestion & { previous: string; replace: boolean; selected: boolean };

export function styleSuggestions(item: Item, partyId: string | undefined, view: (resource: string, key: string) => boolean) {
  const result: Suggestion[] = [];
  if (item.disabledFlag !== false) return result;
  if (partyId && view('productItem', 'customers') && view('productItemCustomer', 'customerId') && view('productItemCustomer', 'customerItemCode')) {
    const match = item.customers?.filter((row) => row.customerId === partyId);
    const code = match?.length === 1 ? match[0].customerItemCode?.trim() : null;
    if (code && code.length <= 100) result.push({ field: 'customerStyle', value: code, text: code, source: '本单客户与款号' });
  }
  if (view('productItem', 'brands') && view('productItemBrand', 'brandId') && view('productItemBrand', 'primaryFlag')) {
    const brands = item.brands?.filter((row) => row.primaryFlag);
    const brand = brands?.length === 1 ? brands[0] : null;
    if (brand?.brandId && brand.brandName) result.push({ field: 'brandId', value: brand.brandId, text: brand.brandName, source: '款号主品牌' });
  }
  if (view('productItem', 'factories') && item.factories?.length === 1) {
    const factory = item.factories[0];
    if (factory.factoryName) result.push({ field: 'factoryId', value: factory.factoryId, text: factory.factoryName, source: '唯一指定加工厂' });
  }
  if (view('productItem', 'productYear') && item.productYear) {
    result.push({ field: 'yearName', value: String(item.productYear), text: String(item.productYear), source: '款号' });
  }
  return result;
}

export function previewFill(order: Order, values: Suggestion[], writable: (field: string) => boolean): FillRow[] {
  const limits: Partial<Record<keyof Order, number>> = { terms: 8000, termsTw: 8000, termsEn: 8000, payType: 80, phone: 80, contactName: 100, deliveryAddress: 500, deliveryType: 100, customerStyle: 100 };
  return values.flatMap((row) => {
    const { field, value, text } = row;
    if (!writable(field) || !value || !text || value.length > (limits[field] ?? 500) || value === order[field]) return [];
    if (['taxRate', 'exchangeRate'].includes(field) && displayDecimal(order[field]) === displayDecimal(value)) return [];
    const replace = order[field] != null && order[field] !== '';
    const previous = field.endsWith('Id') ? Reflect.get(order, field.slice(0, -2) + 'Name') : order[field];
    return [{ ...row, previous: replace ? String(previous || '已填写') : '—', replace, selected: !replace }];
  });
}
