import type { DocumentRow, Line } from '/@/api/business/sample/sample-api';
import type { PriceTransfer } from '/@/api/business/sample/quote-batch-api';
import type { SkuOption } from '/@/api/business/product/sku-model';
import { displayDecimal } from '/@/lib/decimal';

// 单张、批量报价共用默认展示。个人列设置仍由 RecordTable 按原字段键合并。
export const quoteLineWidths: Readonly<Record<string, number>> = {
  materialId: 218,
  quantity: 140,
  price: 140,
  spec: 122,
  lossRate: 160,
  lineRemark: 192,
};
export function quoteLineOrder(fields: string[]) {
  const first = ['materialId', 'quantity', 'price'];
  return [...first.filter((k) => fields.includes(k)), ...fields.filter((k) => !first.includes(k))];
}

export function quoteProblem(row: DocumentRow) {
  if (!row.id || row.version == null || row.status !== 'APPROVED' || !row.styleId) return '请选择已审核且可查看款号的报价单';
  if (!/^\d{1,14}(?:\.\d{1,4})?$/.test(displayDecimal(row.amount))) return '报价须为非负数，最多 14 位整数和 4 位小数';
  return '';
}

export function skuProblem(row: DocumentRow, sku: SkuOption) {
  if (!sku.id || sku.version == null || sku.itemId !== row.styleId || !sku.colorName || !sku.sizeName) return '规格信息不完整或款号不符';
  if (sku.priceApprovedFlag !== false) return '价格已审核或状态不可见';
  if ((row.color && row.color !== sku.colorName) || (row.size && row.size !== sku.sizeName)) return '款色或款码不符';
  if (displayDecimal(row.amount) === displayDecimal(sku.outPrice)) return '与原出货价相同';
  return '';
}

export function transferRows(row: DocumentRow, targets: SkuOption[], confirmed: boolean): PriceTransfer[] {
  if (quoteProblem(row) || targets.length > 100 || new Set(targets.map((s) => s.id)).size !== targets.length) return [];
  const entries: PriceTransfer[] = [];
  for (const sku of targets) {
    const replace = sku.outPrice != null && sku.outPrice !== '';
    if (skuProblem(row, sku) || (replace && !confirmed)) return [];
    entries.push({ quoteId: row.id!, quoteVersion: row.version!, skuId: sku.id!, skuVersion: sku.version!, replace });
  }
  return entries;
}

export function invalidDecimal(value: unknown, positive = false) {
  const text = String(value ?? '').trim();
  return !/^\d{1,18}(?:\.\d{1,8})?$/.test(text) || (positive && !/[1-9]/.test(text));
}

// 用统一的八位定点数试算，避免长金额经浮点转换后失去精度。
const scale = 100000000n;
function units(value: unknown) {
  const [whole, fraction = ''] = String(value ?? '').trim().split('.');
  return BigInt(whole || '0') * scale + BigInt(fraction.padEnd(8, '0'));
}
const round = (product: bigint, base: bigint) => (product + base / 2n) / base;
const money = (value: bigint) => displayDecimal(String(value / scale) + '.' + String(value % scale).padStart(8, '0'));

// 仅完整工序可参与重算。已填零工价有效，工时不替代单件用量。
export function previewCraftCost(rows: Line[]) {
  if (!rows.length) return;
  let total = 0n;
  for (const { quantity, price } of rows) {
    if (invalidDecimal(quantity, true) || invalidDecimal(price)) return;
    total += round(units(quantity) * units(price), scale);
  }
  return total < 10n ** 26n ? money(total) : undefined;
}

// 与服务端一致，逐行金额和加计利润后的金额分别按 8 位小数四舍五入。
export function previewAmount(quote: DocumentRow) {
  if (!quote.lines?.length) return;
  let materials = 0n;
  for (const { quantity, price, lossRate } of quote.lines) {
    if (invalidDecimal(quantity, true) || invalidDecimal(price)) return;
    if (String(lossRate ?? '').trim() && (invalidDecimal(lossRate) || units(lossRate) > 100n * scale)) return;
    materials += round(units(quantity) * units(price) * (100n * scale + units(lossRate)), 100n * scale * scale);
  }
  for (const k of ['laborCost', 'otherCost', 'profitRate']) {
    if (String(quote[k] ?? '').trim() && invalidDecimal(quote[k])) return;
  }
  const cost = materials + units(quote.laborCost) + units(quote.otherCost);
  const total = round(cost * (100n * scale + units(quote.profitRate)), 100n * scale);
  return money(total);
}
