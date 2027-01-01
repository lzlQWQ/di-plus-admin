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

export type MacroQuery = CapacityRange & { period: 'DAY' | 'WEEK' | 'MONTH' };

export interface SchedulePlan {
  id: Id;
  number: string;
  bizDate: string;
  productionIdLabel: string;
  status: 'DRAFT' | 'APPROVED';
  quantity: string;
}

export interface LaborHours {
  /** 原排班人数乘原日合计工时。 */
  total: string;
  /** 实际刷新时的班组分项，缺少快照或当前无权查看时两项一起省略。 */
  regular?: string;
  extra?: string;
}

export interface MacroPeriod {
  laborHours?: LaborHours;
  startDate: string;
  endDate: string;
  workingDays: number;
  missingDays: number;
  capacity?: string | null;
  occupied: string;
  available?: string | null;
  loadRate?: string | null;
  draftQty: string;
  approvedQty: string;
  plans: SchedulePlan[];
}

export interface CapacityDay {
  laborHours?: LaborHours;
  workers?: number;
  shiftHours?: string;
  minutesPerPiece?: string;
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
export type PlanLine = Pick<ScheduleSplit, 'factoryId' | 'lineId' | 'capacity'>;
export type Placement = DayPlan & PlanLine & { occupied: string };
export type CrossPlan = { plan: ScheduleSplit; alternatives: PlanLine[] };
export type Move = ScheduleKey & Pick<ScheduleSplit, 'bizDate' | 'factoryId' | 'lineId'>;
export type Labor = { workers: number; shiftHours: string; minutesPerPiece: string };
export type Workload = Pick<CapacityDay, 'bizDate' | 'id' | 'version'> & Labor;
export type GroupAction = 'releaseGroup' | 'reverseGroup';
