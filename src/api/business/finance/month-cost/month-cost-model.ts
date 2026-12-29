import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { NoteQuery, NoteRow } from '/@/components/business/report-note/notes';
import type { Id } from '/@/types/id';

export type Book = 'finished' | 'material';
export interface Period {
  book: Book;
  month: string;
  warehouseId: Id;
}
export type CostQuery = Period & HeaderQuery & NoteQuery & { pageNum: number; pageSize: number };
export interface Change extends Period {
  version: number;
  stockVersion: number;
}
export interface CostRow extends NoteRow {
  id: Id;
  itemCode?: string;
  batch?: string;
  opening?: string;
  inbound?: string;
  outbound?: string;
  closing?: string;
  openingAmount?: string;
  price?: string;
  amount?: string;
  difference?: string;
  inboundAmount?: string;
  weightedPrice?: string;
  weightedOutboundAmount?: string;
}
export interface CostPage {
  book: string;
  month: string;
  warehouseName: string;
  stockVersion: number;
  version: number;
  stockClosed: boolean;
  canOperate: boolean;
  status: '未盘点' | '草稿' | '已审核' | '已月结' | '已锁期';
  total: number;
  list: CostRow[];
  totalAmount?: string;
  totalDifference?: string;
  history?: { time: string; operation: string }[];
}
export type Price = { lotId: Id } & ({ price: string; inboundAmount?: string } | { price?: string; inboundAmount: string });
export type Action = 'approve' | 'revoke' | 'close' | 'reopen' | 'lock' | 'unlock' | 'force';
