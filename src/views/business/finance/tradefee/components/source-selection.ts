import { combinedQuantity, type FeeSource } from '/@/api/business/finance/tradefee/tradefee-model';
import { compareNumber, displayDecimal } from '/@/lib/decimal';

export const sourceLimit = 50;
export const sourceKey = (row: FeeSource, invoice: boolean) => (invoice ? row.sourceLineId! : row.sourceId);
const positive = (value?: string) => compareNumber(displayDecimal(value), '0') === 1;
export const fitsHeader = (value?: string) => /^\d{1,14}(?:\.\d{1,6})?$/.test(displayDecimal(value));
export const fitsStock = (value?: string) => /^\d{1,26}(?:\.\d{1,10})?$/.test(displayDecimal(value));

// 选行时允许多张出库的尾数相加。只在整票核对时要求小数能无损保存到票头。
export function invoiceQuantityIssue(rows: FeeSource[]) {
  return fitsHeader(combinedQuantity(rows)) ? '' : '合计数量最多 14 位整数、6 位小数，请调整货品组合';
}

// 手动勾选、全选、回填和保存共用来源规则。锁定库存、占用和版本仍由服务端在保存事务内复核。
export function sourceIssue(row: FeeSource, invoice: boolean, previous?: readonly FeeSource[], itemized = false) {
  if (
    !row.sourceId ||
    !Number.isSafeInteger(row.sourceVersion) ||
    row.sourceVersion < 0 ||
    row.sourceVersion > 2147483647 ||
    (invoice && !row.sourceLineId)
  )
    return '来源或版本不完整';
  if (!positive(row.quantity)) return '数量须大于零';
  if (invoice && !positive(row.price)) return '缺少有效出库价';
  if (invoice) {
    if (!fitsStock(row.quantity) || !fitsStock(row.price)) return '原单数量或价格超出精度';
    if (!itemized && !fitsHeader(row.price)) return '出库价超出票头精度，可选分行计价';
    if (!previous && !fitsHeader(row.quantity)) return '数量超出票头精度，需核对合计数量';
  }
  if (!previous) return '';
  if (previous.some((item) => sourceKey(item, invoice) === sourceKey(row, invoice))) return '已在明细中';
  if (previous.length >= sourceLimit) return '已达 50 行上限';
  if (!invoice) return '';
  if (!row.unit?.trim()) return '单位缺失或无权查看';
  if (itemized) {
    if (!row.customerId || !row.customerName?.trim()) return '客户缺失或无权查看';
    if (!row.currencyCode?.trim() || row.currencyCode.length > 48) return '出库日币种不可用';
    if (previous.some((item) => item.sourceId === row.sourceId && item.sourceVersion !== row.sourceVersion)) return '来源已变更，请重新选单';
  }
  const first = previous[0];
  if (!first) return '';
  if (row.unit !== first.unit) return '单位不同';
  if (itemized) {
    if (row.customerId !== first.customerId) return '客户不同';
    if (row.currencyCode !== first.currencyCode) return '币种不同';
    return '';
  }
  if (row.sourceId !== first.sourceId) return '非同一出库单';
  if (row.sourceVersion !== first.sourceVersion) return '来源已变更，请重新选单';
  if (compareNumber(displayDecimal(row.price), displayDecimal(first.price)) !== 0) return '出库价不同';
  return '';
}

export function batchIssue(rows: FeeSource[], invoice: boolean, itemized = false) {
  if (rows.length > sourceLimit) return '每次最多选择 50 行';
  for (const [index, row] of rows.entries()) {
    const issue = sourceIssue(row, invoice, rows.slice(0, index), itemized);
    if (issue) return '第 ' + (index + 1) + ' 行' + issue;
  }
  if (invoice && combinedQuantity(rows).split('.')[0].length > 14) return '合票数量超出范围，请拆分开票';
  return '';
}

export function sameSource(row: FeeSource, next: FeeSource, itemized: boolean) {
  return (
    next.sourceVersion === row.sourceVersion &&
    next.sourceId === row.sourceId &&
    next.sourceLineId === row.sourceLineId &&
    next.unit === row.unit &&
    displayDecimal(next.quantity) === displayDecimal(row.quantity) &&
    displayDecimal(next.price) === displayDecimal(row.price) &&
    (!itemized ||
      (next.customerId === row.customerId &&
        next.customerName === row.customerName &&
        next.currencyCode === row.currencyCode &&
        next.goods === row.goods &&
        next.sourceNumber === row.sourceNumber))
  );
}
