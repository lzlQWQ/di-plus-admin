import Decimal from 'decimal.js';
import { compareNumber, displayDecimal } from '/@/lib/decimal';
import type { Id } from '/@/types/id';
import type { FeeRow, InvoiceItem } from '/@/api/business/finance/tradefee/tradefee-model';
import { fitsHeader, fitsStock } from '/@/views/business/finance/tradefee/components/source-selection';

const Money = Decimal.clone({ precision: 48, rounding: Decimal.ROUND_HALF_UP });
const amountLimit = new Money('100000000000000000000');
type Issue = { row: InvoiceItem; field: 'declarePrice' | 'remark'; message: string };

const priceHint = '请填写正数申报价，整数最多 12 位，小数最多 6 位';
function validPrice(price: string, original: string | undefined, itemized: boolean) {
  if (compareNumber(price, '0') !== 1) return false;
  // 未改的值由后端直接取原价或旧单快照，只有客户端手填并发往服务端的申报价受 12/6 限制。
  if (compareNumber(price, original) === 0) return itemized ? fitsStock(price) : fitsHeader(price);
  return /^\d{1,12}(?:\.\d{1,6})?$/.test(price);
}

export function previewHeader(row: Partial<FeeRow>, old?: FeeRow) {
  const price = displayDecimal(row.declarePrice);
  if (!validPrice(price, old ? old.declarePrice : row.price, false)) return { issue: priceHint };
  if (!fitsHeader(row.quantity)) return { issue: '请核对单据数量，整数最多 14 位，小数最多 6 位' };
  const amount = new Money(row.quantity!).times(price).toDecimalPlaces(2);
  if (amount.lte(0) || amount.gte(amountLimit)) return { issue: '开票金额须至少为一分，整数最多 20 位' };
  return { amount: amount.toFixed(2) };
}

// 金额按行四舍五入再求和。旧票仍按原合计数量乘统一申报价，不能在这里重新分摊。
export function previewInvoice(rows: InvoiceItem[], showRemark: boolean, old?: InvoiceItem[]) {
  const amounts = new Map<Id, string>();
  const previous = new Map(old?.map((row) => [row.sourceLineId, row.declarePrice]));
  let sum = new Money(0);
  let invalid: Issue | undefined;
  let missing: Issue | undefined;
  let differences = 0;
  for (const [index, row] of rows.entries()) {
    const prefix = '第 ' + (index + 1) + ' 行';
    const price = displayDecimal(row.declarePrice);
    if (!validPrice(price, old ? previous.get(row.sourceLineId) : row.price, true)) {
      invalid ??= { row, field: 'declarePrice', message: prefix + priceHint };
      continue;
    }
    if (compareNumber(row.quantity, '0') !== 1) {
      invalid ??= { row, field: 'declarePrice', message: prefix + '来源数量无效，请重新核对来源' };
      continue;
    }
    const amount = new Money(row.quantity).times(price).toDecimalPlaces(2);
    if (amount.lte(0) || amount.gte(amountLimit)) {
      invalid ??= { row, field: 'declarePrice', message: prefix + '开票金额须至少为一分，整数最多 20 位' };
      continue;
    }
    sum = sum.plus(amount);
    if (sum.gte(amountLimit)) invalid ??= { row, field: 'declarePrice', message: '合计开票金额超出范围，请拆分开票' };
    amounts.set(row.sourceLineId!, amount.toFixed(2));
    if (showRemark && (row.remark?.length ?? 0) > 500) invalid ??= { row, field: 'remark', message: prefix + '差异说明最多 500 字' };
    if (compareNumber(price, row.price) !== 0) {
      differences++;
      if (!showRemark || !row.remark?.trim()) {
        missing ??= {
          row,
          field: 'remark',
          message: prefix + (showRemark ? '申报价与出库价不同，请填写差异说明后再核价' : '核价需查看差异说明，请核对事由权限'),
        };
      }
    }
  }
  return { amounts, total: !invalid && rows.length ? sum.toFixed(2) : undefined, invalid, missing, differences };
}

// 用户在录入过程中可能被撤权。不能跳过变动字段后把其余内容当作完整结果保存。
export function itemWriteIssue(rows: InvoiceItem[], old: InvoiceItem[] | undefined, write: (key: string) => boolean) {
  const previous = new Map(old?.map((item) => [item.sourceLineId, item]));
  if (old && rows.length !== old.length) return '原有货品行不可增删，请重新打开单据';
  for (const row of rows) {
    const before = previous.get(row.sourceLineId);
    if (old && (!before || before.sourceId !== row.sourceId || before.sourceVersion !== row.sourceVersion)) return '来源已变化，请重新打开单据';
    if (!write('declarePrice') && compareNumber(row.declarePrice, before ? before.declarePrice : row.price) !== 0)
      return '申报价权限已变化，请重新打开单据';
    if (!write('remark') && (row.remark?.trim() ?? '') !== (before?.remark?.trim() ?? '')) return '差异说明权限已变化，请重新打开单据';
  }
  return '';
}
