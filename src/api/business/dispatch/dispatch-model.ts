import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Action =
  | 'approve'
  | 'revoke'
  | 'confirm'
  | 'unconfirm'
  | 'online'
  | 'offline'
  | 'supplement'
  | 'adjust'
  | 'handover'
  | 'receive'
  | 'rework'
  | 'repair'
  | 'reverse'
  | 'cancel';
export type Status = 'DRAFT' | 'APPROVED' | 'READY' | 'ONLINE' | 'OFFLINE' | 'PENDING' | 'RECEIVED' | 'REWORK' | 'CANCELLED';

/** 制单工序行用于定位，派工仍只提交工序档案主键。 */
export interface TicketProcess {
  stepId: Id;
  processId: Id;
  processName: string;
  processCode?: string;
  workHours?: string;
  price?: string;
}

export interface Dispatch {
  readonly planId?: Id;
  readonly mpsId?: Id;
  id: Id;
  version: number;
  number?: string;
  status?: Status;
  ticketId?: Id;
  ticketNumber?: string;
  processId?: Id;
  processName?: string;
  employeeId?: Id;
  employeeName?: string;
  planDate?: string;
  planQuantity?: string;
  quantity?: string;
  onlineAt?: string;
  offlineAt?: string;
  receiverId?: Id;
  receiverName?: string;
  sendTeamId?: Id;
  sendTeamName?: string;
  receiveTeamId?: Id;
  receiveTeamName?: string;
  warehouseId?: Id;
  warehouseName?: string;
  locationId?: Id;
  locationName?: string;
  sentAt?: string;
  receivedAt?: string;
  receivedQuantity?: string;
  reworkQuantity?: string;
  repairedQuantity?: string;
  reason?: string;
  remark?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Record<string, string[]>;
}

export interface DispatchQuery extends HeaderQuery {
  productionId?: Id;
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: Status | '';
  planDate?: string | null;
  extensionFilter?: string;
}
