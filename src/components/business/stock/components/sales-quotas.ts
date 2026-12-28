import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';
import type { SalesLine, SalesOrder } from '/@/api/business/sales/order/order-model';
import type { Line } from '/@/api/business/stock/stock-api';
import { numberIssue } from './detail-lines';

export type SalesTransfer = { salesOrderId: Id; version: number; lineIds: Id[] };
export type Quota = { value: Id; label: string; skuId: Id; po?: string; available: string };
const Exact = Decimal.clone({ precision: 80 });

// 转单时按原行主键重取余量，禁止把同款同色的不同订单行合并，单行失效时整批返回。
export function selectedQuotas(input: SalesTransfer, order: SalesOrder, rows: SalesLine[], format: (row: SalesLine) => string) {
  if (input.salesOrderId !== order.id || input.version !== order.version || order.status !== 'APPROVED' || !order.customerId ||
    !order.number || !input.lineIds.length || input.lineIds.length > 500 || new Set(input.lineIds).size !== input.lineIds.length) return;
  const indexed = new Map(rows.map((row, index) => [row.id, { row, index }]));
  const lineNumbers = new Map(order.lines?.map((line, index) => [line.id, index + 1]));
  const selected: Quota[] = [];
  for (const id of input.lineIds) {
    const entry = indexed.get(id);
    if (!id || !entry?.row.skuId || !entry.row.available || numberIssue('allocate', 'quantity', entry.row.available)) return;
    if (order.lines && !lineNumbers.has(id)) return;
    const label = [order.number, '第 ' + (lineNumbers.get(id) ?? entry.index + 1) + ' 行', format(entry.row)].filter(Boolean).join(' · ');
    selected.push({ value: id, skuId: entry.row.skuId, po: entry.row.po, available: entry.row.available, label });
  }
  return selected;
}

// 同一销售行可拆到多个批次，本单草稿尚未反映在后端余量里。
export function outstanding(quotas: Quota[], lines: Line[]) {
  const used = new Map<string, Decimal>();
  for (const line of lines) {
    if (typeof line.salesLineId !== 'string' || typeof line.quantity !== 'string' || numberIssue('allocate','quantity',line.quantity)) continue;
    used.set(line.salesLineId, (used.get(line.salesLineId) ?? new Exact(0)).plus(line.quantity));
  }
  return quotas.map((q) => ({ ...q, remaining: new Exact(q.available).minus(used.get(q.value) ?? 0).toFixed() }));
}
