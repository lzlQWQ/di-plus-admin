import type { Combination, Item, ItemSize, Sku } from '/@/api/business/product/item/item-model';
import { amounts } from '/@/api/business/product/sku-model';
import { compareNumber, displayDecimal } from '/@/lib/decimal';

export type Amount = (typeof amounts)[number];
export type ScopeRow = {
  id: string;
  color: string;
  size: string;
  brand: string;
  barcode?: string;
  condition: string;
  combination: Omit<Combination, 'barcode'>;
  target?: Pick<Sku, 'id' | 'version'>;
  prices: Partial<Record<Amount, { before: string; after: string; changed: boolean; missing: boolean; source: string }>>;
};

const keyOf = (entry: Combination) => [entry.itemColorId, entry.itemSizeId, entry.itemBrandId ?? ''].join('/');
const nameOf = (entry: { code: string; name: string }) => [...new Set([entry.code, entry.name].filter(Boolean))].join(' · ');

// 与服务端同序，分码出货价为零也生效。来源缺价始终保留原值。
function prices(item: Item, size: ItemSize | undefined, fields: readonly Amount[], sku?: Sku) {
  const values: ScopeRow['prices'] = {};
  for (const field of fields) {
    const bySize = field === 'outPrice' && size?.outPrice != null;
    const source = bySize ? size.outPrice : item[field];
    const before = displayDecimal(sku?.[field]);
    const after = displayDecimal(source ?? sku?.[field]);
    values[field] = {
      before, after, missing: source == null,
      source: source == null ? (sku ? '缺价，保留原值' : '未定价') : bySize ? '款码价' : '款号价',
      changed: source != null && compareNumber(before, after) !== 0,
    };
  }
  return values;
}

/** 仅启用色码及品牌的缺失原款可以补发。停用原款仍占用组合，独立子款不占用。 */
export function missingCombinations(item: Item, brands: ReadonlyMap<string, string>, fields: readonly Amount[]) {
  const occupied = new Set(item.skus?.filter((row) => !row.subItemCode).map(keyOf));
  const sizes = item.sizes?.filter((row) => row.id && row.disabledFlag === false) ?? [];
  const options = item.splitBrandFlag ? [...brands.keys()] : [undefined];
  const rows: ScopeRow[] = [];
  for (const color of item.colors ?? []) {
    if (!color.id || color.disabledFlag !== false) continue;
    const label = nameOf(color);
    for (const size of sizes) {
      if (!size.id) continue;
      const name = nameOf(size);
      const defaults = prices(item, size, fields);
      for (const itemBrandId of options) {
        const combination = { itemColorId: color.id, itemSizeId: size.id, ...(itemBrandId ? { itemBrandId } : {}) };
        const id = keyOf(combination);
        if (occupied.has(id)) continue;
        rows.push({ id, combination, color: label, size: name, brand: itemBrandId ? brands.get(itemBrandId)! : '',
          condition: '', prices: defaults });
      }
    }
  }
  return rows;
}

/** 继承主表明确勾选的范围。没有勾选时提供备选，不自动提交任何行。 */
export function priceCandidates(item: Item, brands: ReadonlyMap<string, string>, initial: ReadonlyMap<string, number>,
  canInitialize: (key: Amount) => boolean, showBarcode: boolean) {
  const colors = new Map(item.colors?.map((row) => [row.id, row]));
  const sizes = new Map(item.sizes?.map((row) => [row.id, row]));
  const rows: ScopeRow[] = [];
  for (const sku of item.skus ?? []) {
    if (initial.size && !initial.has(sku.id)) continue;
    const { id, version, itemColorId, itemSizeId, itemBrandId } = sku;
    const color = colors.get(itemColorId);
    const size = sizes.get(itemSizeId);
    const brand = itemBrandId && brands.get(itemBrandId);
    const values = prices(item, size, amounts, sku);
    let condition = '';
    if (!Number.isInteger(version) || (initial.size && initial.get(id) !== version)) condition = '规格版本已变';
    else if (sku.subItemCode) condition = '子款单独定价';
    else if (sku.priceApprovedFlag !== false) condition = sku.priceApprovedFlag ? '价格已审核' : '无法核对审核状态';
    else if (!color || !size) condition = '款色或款码不可用';
    else if (item.splitBrandFlag ? !brand : !!itemBrandId) condition = '品牌不可用';
    else if (amounts.every((key) => values[key]!.missing)) condition = '无来源价';
    else if (!amounts.some((key) => values[key]!.changed)) condition = '价格相同';
    else if (amounts.every((key) => sku[key] == null) && amounts.some((key) => values[key]!.changed && !canInitialize(key)))
      condition = '缺少首次定价权限';
    rows.push({
      id, condition, target: { id, version }, combination: { itemColorId, itemSizeId, itemBrandId },
      color: color ? nameOf(color) : '—', size: size ? nameOf(size) : '—', brand: brand ?? '—',
      barcode: showBarcode ? sku.barcode : undefined, prices: values,
    });
  }
  return rows;
}
