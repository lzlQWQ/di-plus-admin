import { getRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import { canView, type DocumentRow, type Kind } from './cooperation-api';

export type BuyKind = 'buy' | 'buyin' | 'buyreturn';
export interface TraceEntry {
  kind: BuyKind;
  id: Id;
  version: number;
  number: string;
}
export interface ReceiptTotals {
  postedReturn: string;
  pendingReturn: string;
  netInbound: string;
  reviewed: string;
  awaiting: string;
}
export interface ReturnLine {
  number: string;
  seq: number;
  quantity: string;
  status: 'DRAFT' | 'APPROVED' | 'POSTED';
}
export interface ReceiptLine extends ReturnLine {
  financeApproved: boolean;
  totals: ReceiptTotals;
  returns: ReturnLine[];
}
export interface BuyTraceLine {
  seq: number;
  style: string;
  quantity: string;
  pendingInbound: string;
  postedInbound: string;
  totals: ReceiptTotals;
  receipts: ReceiptLine[];
}
export interface BuyReceiptTrace {
  number: string;
  lines: BuyTraceLine[];
}

const sources: BuyKind[] = ['buy', 'buyin', 'buyreturn'];
const fields = ['number', 'status', 'lines', 'lineType', 'styleId', 'quantity', 'available'];

export function traceEntry(kind: Kind, row: DocumentRow): TraceEntry | undefined {
  if (kind !== 'buy' && kind !== 'buyin' && kind !== 'buyreturn') return;
  if (kind === 'buy' ? row.status !== 'APPROVED' : !['DRAFT', 'APPROVED', 'POSTED'].includes(row.status ?? '')) return;
  if (typeof row.id !== 'string' || !/^[1-9]\d{0,18}$/.test(row.id) || typeof row.version !== 'number' ||
    !Number.isSafeInteger(row.version) || row.version < 0 || !row.number?.trim()) return;
  // 整链授权，任意一端缺少行、数量或来源时均不展示核对入口。
  if (!sources.every((source) => fields.every((field) => canView(source, field)))) return;
  if (!canView('buy', 'supplierId') || !canView('buyin', 'financeApproved')) return;
  if (!sources.slice(1).every((source) => ['warehouseId', 'sourceId', 'sourceLineId'].every((key) => canView(source, key)))) return;
  return { kind, id: row.id, version: row.version, number: row.number };
}

export function buyReceiptTrace(entry: TraceEntry) {
  return getRequest(`/admin/cooperation/${entry.kind}/${entry.id}/buy-receipt-trace`, { version: entry.version }) as unknown as
    Promise<ResponseModel<BuyReceiptTrace>>;
}

// 确认可见数据包含当前原单。金额、规格、数量均不作为匹配条件。
export function includesEntry(data: BuyReceiptTrace, entry: TraceEntry) {
  if (!data?.number || !data.lines?.length) return false;
  if (entry.kind === 'buy') return data.number === entry.number;
  return data.lines.some((line) => matchesEntry(line, entry));
}

export function matchesEntry(line: BuyTraceLine, entry: TraceEntry) {
  return line.receipts.some((item) => entry.kind === 'buyin' ? item.number === entry.number :
    entry.kind === 'buyreturn' && item.returns.some((row) => row.number === entry.number));
}
