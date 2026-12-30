import { combinedQuantity, type FeeSource } from '/@/api/business/finance/tradefee/tradefee-model';
import { compareNumber, displayDecimal } from '/@/lib/decimal';

export const sourceLimit = 50;
export const sourceKey = (row: FeeSource, invoice: boolean) => (invoice ? row.sourceLineId! : row.sourceId);
const positive = (value?: string) => compareNumber(displayDecimal(value), '0') === 1;

// 手动勾选、全选、回填和保存共用来源规则。锁定库存、占用和版本仍由服务端在保存事务内复核。
export function sourceIssue(row: FeeSource, invoice: boolean, previous?: readonly FeeSource[]) {
  if (!row.sourceId || !Number.isSafeInteger(row.sourceVersion) || row.sourceVersion < 0 || (invoice && !row.sourceLineId)) return '来源不完整';
  if (!positive(row.quantity)) return '数量须大于零';
  if (invoice && !positive(row.price)) return '缺少有效出库价';
  if (!previous) return '';
  if (previous.some((item) => sourceKey(item, invoice) === sourceKey(row, invoice))) return '已在明细中';
  if (previous.length >= sourceLimit) return '已达 50 行上限';
  if (!invoice) return '';
  if (!row.unit?.trim()) return '单位缺失或无权查看';
  const first = previous[0];
  if (!first) return '';
  if (row.sourceId !== first.sourceId) return '非同一出库单';
  if (row.sourceVersion !== first.sourceVersion) return '来源已变更，请重新选单';
  if (row.unit !== first.unit) return '单位不同';
  if (compareNumber(displayDecimal(row.price), displayDecimal(first.price)) !== 0) return '出库价不同';
  return '';
}

export function batchIssue(rows: FeeSource[], invoice: boolean) {
  if (rows.length > sourceLimit) return '每次最多选择 50 行';
  for (const [index, row] of rows.entries()) {
    const issue = sourceIssue(row, invoice, rows.slice(0, index));
    if (issue) return '第 ' + (index + 1) + ' 行' + issue;
  }
  if (invoice && combinedQuantity(rows).split('.')[0].length > 14) return '合票数量超出范围，请拆分开票';
  return '';
}
