import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export interface ScheduleQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  orderId?: Id;
  status?: string;
  scheduleLocked?: boolean;
  startDate?: string;
  endDate?: string;
  extensionFilter?: string;
}

export interface DayPlan {
  bizDate: string;
  capacity: string;
  quantity: string;
}

export interface ScheduleSplit {
  productionId: Id;
  mpsLineId?: Id;
  factoryId: Id;
  lineId: Id;
  bizDate: string;
  capacity: string;
  quantity: string;
  remark?: string;
  extensions?: Values;
}

export interface CapacityRange {
  factoryId: Id;
  lineId: Id;
  startDate: string;
  endDate: string;
}

export interface CapacityDay {
  id?: Id;
  version?: number;
  bizDate: string;
  working: boolean;
  capacity?: string;
  occupied?: string;
  available?: string;
}

export type CapacityChange = Pick<CapacityDay, 'id' | 'version' | 'bizDate'> & { capacity: string };
export type ScheduleKey = { id: Id; version: number };
export type LockAction = 'lock' | 'unlock';
