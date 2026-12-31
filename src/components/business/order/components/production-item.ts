import type { Item, ItemQuery, ItemStage, Sku } from '/@/api/business/product/item/item-model';
import type { CustomerArchiveVO } from '/@/api/business/customer/customer-model';
import type { Line, Order } from '/@/api/business/order/order-api';
import type { Id } from '/@/types/id';
import { styleSuggestions, type Suggestion } from '/@/components/business/order/components/archive-fill';

type View = (resource: string, field: string) => boolean;
type Choice = { id?: Id; code: string; name: string; disabledFlag?: boolean };
export interface ProductionStyle {
  item: Item;
  skuRows?: (line: Line) => Sku[];
  accepts: (line: Pick<Line, 'color' | 'colorCode' | 'sizeName'>) => boolean;
}

export function productionItemQuery(pageNum: number, pageSize: number, keyword: string, stage?: ItemStage,
  allowed?: boolean, customerId?: Id): ItemQuery {
  return {
    pageNum, pageSize, disabledFlag: false, orderScene: 'PRODUCTION',
    ...(keyword.trim() ? { keyword: keyword.trim() } : {}),
    ...(stage && stage !== 'all' ? { designFlag: stage === 'design' } : {}),
    ...(allowed == null ? {} : { orderAllowedFlag: allowed }),
    ...(customerId ? { customerId } : {}),
  };
}

export function canReadPairs(view: View) {
  return ['colors', 'sizes', 'skus'].every(key => view('productItem', key)) &&
    ['productItemColor', 'productItemSize', 'productSku'].every(resource => view(resource, 'disabledFlag'));
}

function active<T extends Choice>(rows: T[] | undefined) {
  return (rows || []).filter(row => row.disabledFlag === false && !!row.id && !!(row.code || row.name));
}

// 当前款色、款码关联行主键不同于公共颜色和尺码主键。同名款色可凭唯一色号消歧。
function resolver(rows: Choice[]) {
  const aliases = new Map<string, Id | undefined>();
  const codes = new Map<string, Choice | undefined>();
  for (const row of rows) {
    if (row.code) codes.set(row.code, codes.has(row.code) ? undefined : row);
    for (const key of new Set([row.code, row.name])) {
      if (key) aliases.set(key, aliases.has(key) ? undefined : row.id);
    }
  }
  return (value?: string, code?: string) => {
    if (!code) return value ? aliases.get(value) : undefined;
    const row = codes.get(code);
    return row && (!value || row.name === value || row.code === value) ? row.id : undefined;
  };
}

export function productionStyle(data: Item, view: View): ProductionStyle {
  if (!canReadPairs(view)) throw new Error('配码需查看款色、款码、规格及各自的启停状态');
  if (!data.id || data.ownerSetId || !data.code || !data.name || data.disabledFlag === true || data.version == null)
    throw new Error('请选择启用的独立款号并核对档案权限');
  const skus = data.skus || [];
  const pairs = new Map<Id, Set<Id>>();
  for (const sku of skus) {
    if (sku.disabledFlag !== false || !sku.itemColorId || !sku.itemSizeId) continue;
    const sizes = pairs.get(sku.itemColorId) ?? new Set<Id>();
    sizes.add(sku.itemSizeId);
    pairs.set(sku.itemColorId, sizes);
  }
  const colors = active(data.colors);
  const sizes = active(data.sizes);
  const enabledColors = new Set(colors.map(row => row.id));
  const enabledSizes = new Set(sizes.map(row => row.id));
  const availableColors = new Set<Id>();
  const availableSizes = new Set<Id>();
  for (const [color, group] of pairs) {
    if (!enabledColors.has(color)) continue;
    for (const size of group) if (enabledSizes.has(size)) {
      availableColors.add(color);
      availableSizes.add(size);
    }
  }
  const item = {
    ...data,
    colors: skus.length ? colors.filter(row => availableColors.has(row.id!)) : colors,
    sizes: skus.length ? sizes.filter(row => availableSizes.has(row.id!)) : sizes,
  };
  if (!item.colors.length || !item.sizes.length) throw new Error('款号缺少可用的款色、尺码或启用规格，请先维护档案');
  const colorId = resolver(item.colors);
  const sizeId = resolver(item.sizes);
  return {
    item,
    skuRows(line) {
      if (line.itemId !== item.id) return [];
      const color = colorId(line.color, line.colorCode);
      const size = sizeId(line.sizeName);
      if (!color || !size || !pairs.get(color)?.has(size)) return [];
      return skus.filter(sku => sku.disabledFlag === false && sku.itemColorId === color && sku.itemSizeId === size);
    },
    accepts(line) {
      const color = colorId(line.color, line.colorCode);
      const size = sizeId(line.sizeName);
      return !!color && !!size && (!skus.length || pairs.get(color)?.has(size) === true);
    },
  };
}

export function onlyStyle(lines: Line[] = []) {
  const id = lines[0]?.itemId;
  return id && lines.every(line => line.itemId === id) ? lines[0] : undefined;
}

// 仅上送本次确实需要重验款号的单据。旧款历史行仅改数量、单头或备注时保留原口径。
export function changedVariants(lines: Line[], initial: Line[]) {
  const previous = new Map(initial.filter(line => line.id).map(line => [line.id, line]));
  return lines.filter(line => {
    const before = line.id && previous.get(line.id);
    return !before || (!!line.skuId && (line.skuId !== before.skuId || line.skuVersion !== before.skuVersion)) ||
      (['itemId', 'color', 'colorCode', 'sizeName'] as const)
      .some(key => (before[key] ?? '') !== (line[key] ?? ''));
  });
}

export function styleDefaults(item: Item, partyId: Id | undefined, view: View, maySetCustomer: boolean): Suggestion[] {
  const defaults: Suggestion[] = [];
  if (!partyId && maySetCustomer && view('productItem', 'customers') && view('productItemCustomer', 'customerId') &&
      view('customer', 'name')) {
    const rows = item.customers || [];
    const chosen = rows.length === 1 ? rows : view('productItemCustomer', 'primaryFlag') ? rows.filter(row => row.primaryFlag) : [];
    const customer = chosen.length === 1 ? chosen[0] : undefined;
    if (customer?.customerId && customer.customerName) {
      partyId = customer.customerId;
      defaults.push({ field: 'partyId', value: partyId, text: customer.customerName, source: '款号客户' });
    }
  }
  return [...defaults, ...styleSuggestions(item, partyId, view)];
}

export function customerDefaults(customer: CustomerArchiveVO, view: View): Suggestion[] {
  const rows: Suggestion[] = [];
  const add = (field: keyof Order, source: string, value?: string | null, text = value) => {
    if (value && text && view('customer', source)) rows.push({ field, value, text, source: '客户档案' });
  };
  add('salesmanId', 'salesmanUserId', customer.salesmanUserId, customer.salesmanName);
  add('taxRate', 'taxRate', customer.taxRate);
  add('contactName', 'contactName', customer.contactName);
  add('phone', 'contactPhone', customer.contactPhone);
  add('deliveryAddress', 'deliveryAddress', customer.deliveryAddress);
  return rows;
}
