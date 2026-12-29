import { displayDecimal } from '/@/lib/decimal';
import type { Item } from '/@/api/business/product/item/item-model';
import type { Order } from '/@/api/business/order/order-api';
import type { BasicCovenantVO } from '/@/api/business/basic/covenant/covenant-model';
import type { PartnerSupplierAddressVO } from '/@/api/business/partner/supplier-address/supplier-address-model';

export type Suggestion = { field: keyof Order; value: string; text: string; source: string };
export type FillRow = Suggestion & { previous: string; replace: boolean; selected: boolean };

type View = (resource: string, field: string) => boolean;

/** 新采购单按付款方式匹配唯一默认条款。手选、手工清空或改过任一语种时不再自动替换。 */
export function applyDefaultCovenant(
  order: Order,
  clauses: BasicCovenantVO[],
  previous: BasicCovenantVO | null | undefined,
  access: { view: View; write: (key: string) => boolean; initial: boolean; title: string }
) {
  if (order.id || previous === null || !access.write('covenantId') ||
    !['name', 'covenantType', 'disabledFlag', 'defaultFlag', 'payType'].every((key) => access.view('basicCovenant', key))) return previous;
  const texts = [['terms', 'covenant'], ['termsTw', 'covenantTw'], ['termsEn', 'covenantEn']] as const;
  if ((order.covenantId || undefined) !== previous?.id ||
    texts.some(([field, key]) => access.write(field) && (order[field] || '') !== (previous?.[key] || ''))) return null;
  const defaults = clauses.filter((v) => v.defaultFlag && v.disabledFlag === false && v.covenantType === access.title && v.name);
  const exact = order.payType ? defaults.filter((v) => v.payType === order.payType) : [];
  const candidates = exact.length ? exact : defaults.filter((v) => !v.payType);
  // 只有初次打开、未填写付款方式且无通用条款时，才允许唯一专用条款反向带入付款方式。
  const selected = candidates.length === 1 ? candidates[0] :
    !candidates.length && !order.payType && access.initial && access.write('payType') && defaults.length === 1 ? defaults[0] : undefined;
  if (!previous && !selected) return;
  order.covenantId = selected?.id;
  order.covenantName = selected?.name ?? undefined;
  if (!order.payType && selected?.payType && access.write('payType')) order.payType = selected.payType;
  for (const [field, key] of texts) {
    if (access.write(field) && access.view('basicCovenant', key)) order[field] = selected?.[key] || undefined;
  }
  return selected;
}

/** 供应商地址保留历史合同文字。只有可见的正式关联键才用于带入。 */
export function addressContract(order: Order, address: PartnerSupplierAddressVO, view: View) {
  if (!order.partyId || order.partyId !== address.supplierId || !order.supplierAddressId || order.supplierAddressId !== address.id ||
    address.disabledFlag !== false || !address.covenantId || !address.covenantName ||
    !['supplierId', 'covenantName', 'disabledFlag'].every((key) => view('partnerSupplierAddress', key)) ||
    !['name', 'covenantType', 'disabledFlag'].every((key) => view('basicCovenant', key))) return;
  return address.covenantId;
}

export function contractSuggestions(id: string, title: string, clause: BasicCovenantVO, view: View, source: string) {
  if (!id || !title || clause.id !== id || clause.covenantType !== title || clause.disabledFlag !== false ||
    !clause.name || !['name', 'covenantType', 'disabledFlag'].every((key) => view('basicCovenant', key))) return [];
  const result: Suggestion[] = [{ field: 'covenantId', value: id, text: clause.name, source }];
  for (const [field, key] of [['payType', 'payType'], ['terms', 'covenant'], ['termsTw', 'covenantTw'], ['termsEn', 'covenantEn']] as const) {
    const value = clause[key];
    if (value && view('basicCovenant', key)) result.push({ field, value, text: value, source: '合同条款' });
  }
  return result;
}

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
