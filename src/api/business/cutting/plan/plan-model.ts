import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export interface CuttingQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: string;
  extensionFilter?: string;
}
export interface CuttingSource {
  readonly mpsId?: Id;
  mpsLineId: Id;
  mpsNumber: string;
  scheduleId?: Id;
  scheduleNumber?: string;
  sourceVersion: number;
  itemCode?: string;
  color?: string;
  sizeName?: string;
  cutDate: string;
  quantity: number;
}
export interface CuttingTicket {
  readonly planId?: Id;
  id: Id;
  number: string;
  quantity: string;
  mpsId: Id;
  mpsLineId: Id;
  version: number;
}
export interface Bundle {
  id: Id;
  ticketNo?: string;
  ticketQty?: number;
  ticketStatus?: string;
  seq?: number;
  parentNo?: string;
  reason?: string;
  scanTime?: string;
}
/** 四岗只接受业务员工字符串主键，省略保留，空数组表示显式清空。 */
export interface CuttingRoster {
  loosenEmployeeIds?: Id[];
  spreadEmployeeIds?: Id[];
  cutEmployeeIds?: Id[];
  bindEmployeeIds?: Id[];
}
export interface CuttingFields extends CuttingRoster {
  actualQty?: number;
  cutDate?: string;
  quantity?: number;
  marker?: string;
  markerLength?: string;
  layers?: number;
  ratio?: number;
  bundleSize?: number;
  remark?: string;
}
export interface CuttingPayload extends CuttingFields {
  id?: Id;
  version?: number;
  mpsLineId?: Id;
  scheduleId?: Id;
  sourceVersion?: number;
  remaining?: number;
  extensions?: Values;
}
export interface CuttingPlan extends CuttingPayload {
  readonly mpsId?: Id;
  excessQty?: number;
  id: Id;
  version: number;
  number?: string;
  mpsNumber?: string;
  scheduleNumber?: string;
  status?: string;
  itemCode?: string;
  color?: string;
  sizeName?: string;
  readonly loosenEmployeeNames?: string[];
  readonly spreadEmployeeNames?: string[];
  readonly cutEmployeeNames?: string[];
  readonly bindEmployeeNames?: string[];
  tickets?: Bundle[];
  createTime?: string;
  updateTime?: string;
}
export type CuttingAction = 'approve' | 'unapprove' | 'void' | 'split' | 'scan' | 'unscan' | 'exception' | 'restore';
export interface Excess {
  id: Id;
  number: string;
  mpsId: Id;
  mpsLineId: Id;
  productionId: Id;
  productionLineId: Id;
  quantity: string;
  version: number;
}
export interface TicketAction {
  id: Id;
  version: number;
  ticketNo?: string;
  splitQty?: number;
  reason?: string;
}
