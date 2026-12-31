import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Kind = 'LOAN' | 'RETURN';
export type Status = 'DRAFT' | 'APPROVED';
export type Purpose = 'PHOTO' | 'INSPECTION';
export type Inspection = 'INTERNAL' | 'EXTERNAL' | 'HQ';
export type Action = 'approve' | 'revoke' | 'delete';
export type Operation = Action | 'return';
export interface Query extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: string;
  kind?: string;
  startDate?: string;
  endDate?: string;
  extensionFilter?: string;
}
export interface Option {
  value: Id;
  label: string;
}
export interface BatchInfo {
  lotName?: string;
  mpsLineId?: Id;
  mpsLineName?: string;
  styleId?: Id;
  styleName?: string;
  skuId?: Id;
  skuName?: string;
  binId?: Id;
  binName?: string;
  color?: string;
  size?: string;
  po?: string;
}
export interface Lot extends Option, BatchInfo {
  available: string;
}
export interface Versioned {
  id: Id;
  version: number;
}
export interface SampleRecord extends Versioned, BatchInfo {
  number?: string;
  date?: string;
  kind?: Kind;
  status?: Status;
  purpose?: Purpose;
  inspection?: Inspection;
  warehouseId?: Id;
  warehouseName?: string;
  lotId?: Id;
  employeeId?: Id;
  employeeName?: string;
  quantity?: string;
  returnedQuantity?: string;
  remainingQuantity?: string;
  sourceId?: Id;
  sourceName?: string;
  stockId?: Id;
  stockName?: string;
  remark?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Values;
}
export interface Draft {
  date?: string | null;
  purpose?: Purpose;
  inspection?: Inspection;
  employeeId?: Id;
  warehouseId?: Id;
  lotId?: Id;
  quantity?: string;
  remark?: string;
}
export interface ReturnLine extends Versioned {
  quantity?: string;
}
export interface ReturnBody {
  date: string;
  employeeId: Id;
  records: ReturnLine[];
  autoApprove?: boolean;
  remark?: string;
  extensions?: Values;
}
