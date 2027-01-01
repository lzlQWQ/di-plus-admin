import type { Id } from '/@/types/id';
import type { Mode, Status } from '/@/constants/business/workstation/plan/plan-const';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Key = { id: Id; version: number };
export type Source = 'ORDER' | 'TEAM' | 'GROUP' | 'EMPLOYEE' | 'MACHINE';
export type Step = { id: Id; operationId: Id; label: string };
export type Trace = { id: Id; number: string; mode: Mode; label: string };
export type Choice = Key & { lineId: Id; stepId: Id; label: string };
export type Assignment = { stepId?: Id; employeeId?: Id; equipmentId?: Id; borrowed?: boolean };
export type LineInput = Assignment & {
  id?: Id;
  stationNo?: string;
  lineRemark?: string;
  rowExtensions?: Record<string, string[]>;
};
export type Line = LineInput & {
  operationId?: Id;
  stepIdLabel?: string;
  employeeIdLabel?: string;
  equipmentIdLabel?: string;
};
export type PlanInput = {
  mpsId?: Id;
  mpsVersion?: number;
  mode?: Mode;
  teamId?: Id;
  groupId?: Id;
  remark?: string;
  lines?: LineInput[];
  removedIds?: Id[];
  extensions?: Record<string, string[]>;
};
export type Draft = Omit<PlanInput, 'lines'> & {
  number?: string;
  mpsIdLabel?: string;
  teamIdLabel?: string;
  groupIdLabel?: string;
  status?: Status;
  approvedTime?: string;
  createTime?: string;
  updateTime?: string;
  lines?: Line[];
};
export type Plan = Key & Draft;
export type PlanQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: Status;
  mode?: Mode;
  mpsId?: Id;
  extensionFilter?: string;
};
export type Transition = 'approve' | 'unapprove' | 'void';
export type Selection = { plan: Key; lineId: Id; machinePlan?: Key; machineLineId?: Id };
