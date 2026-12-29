import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Kind = 'semiIn' | 'semiOut' | 'semiTransfer' | 'semiCount' | 'semiAdjust' | 'cutIn' | 'cutOut' | 'cutReturn' | 'cutTransfer' | 'cutIssue';
export type Status = 'DRAFT' | 'APPROVED' | 'POSTED' | 'REVERSED' | 'VOID';
export type Version = { id: Id; version: number };
export interface Query extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  ticketNo?: string;
  boxCode?: string;
  kind?: Kind;
  status?: Status;
  extensionFilter?: string;
}
export interface Draft {
  ticketId?: Id;
  ticketVersion?: number;
  boxCode?: string;
  productionLineId?: Id;
  warehouseId?: Id;
  targetWarehouseId?: Id;
  sourceId?: Id;
  factoryId?: Id;
  quantity?: number;
  remark?: string;
  extensions?: Values;
}
export interface ReceiptTicket {
  ticketId: Id;
  ticketVersion: number;
  ticketNo: string;
  boxCode: string;
  quantity?: number;
}
export interface PieceVO extends Draft, Version {
  number?: string;
  kind?: Kind;
  status?: Status;
  bookQty?: number;
  deltaQty?: number;
  balance?: number;
  reserved?: number;
  available?: number;
  itemCode?: string;
  color?: string;
  sizeName?: string;
  perSet?: number;
  kitQty?: number;
  createBy?: Id;
  createTime?: string;
  updateBy?: Id;
  updateTime?: string;
  ticketNo?: string;
  warehouseName?: string;
  targetWarehouseName?: string;
  sourceNo?: string;
  factoryName?: string;
  createByName?: string;
  updateByName?: string;
}
