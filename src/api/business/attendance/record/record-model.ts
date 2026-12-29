import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';

export type Mode = 'rule' | 'record';
export type Action = 'approval' | 'reversal' | 'rejection' | 'cancellation' | 'restoration';
export interface Attendance {
  id: Id;
  version: number;
  kind: string;
  status?: string;
  name?: string;
  number?: string;
  day?: string;
  employeeId?: Id;
  employeeName?: string;
  ruleId?: Id;
  ruleName?: string;
  weekMask?: number;
  startMinute?: number;
  endMinute?: number;
  breakMinutes?: number;
  tolerance?: number;
  paid?: boolean;
  disabledFlag?: boolean;
  present?: boolean;
  position?: string;
  headcount?: number;
  amount?: string;
  remark?: string;
  createByName?: string;
  createTime?: string;
  updateByName?: string;
  updateTime?: string;
  extensions?: Values;
  history?: string[];
}
export interface Query {
  pageNum: number;
  pageSize: number;
  kind?: string;
  status?: string;
  name?: string;
  number?: string;
  day?: string | null;
  employeeId?: Id;
  extensionFilter?: string;
}
export interface Summary {
  period?: string;
  scheduled?: number;
  worked?: number;
  leaveMinutes?: number;
  paidMinutes?: number;
  overtime?: number;
  late?: number;
  early?: number;
  missing?: number;
  rollCalls?: number;
  salary?: string;
}
export interface Calculation {
  month?: string | null;
  employeeId?: Id;
  hourlyRate?: string | null;
  overtimeRate?: string | null;
}
export const ruleKinds: Record<string, string> = { SHIFT: '班次', LEAVE: '假别', ROLL_CALL: '点名计划' };
export const recordKinds: Record<string, string> = {
  SCHEDULE: '周排班',
  ADJUST: '调班',
  CLOCK: '打卡',
  CORRECTION: '补卡',
  LEAVE: '请假',
  OVERTIME: '加班',
  ROLL_CALL: '点名',
  APPLY: '用工申请',
  INSURANCE: '参保记录',
  OUTSIDE: '外出登记',
};
export const states: Record<string, string> = { PENDING: '待审', APPROVED: '已审核', REJECTED: '已驳回', CANCELLED: '已作废', RESTORED: '已归岗' };
export const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
export const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
export function days(mask = 0) {
  return weekdays.filter((_, index) => mask & (1 << index));
}
export function minutes(value?: number) {
  if (value == null) return '';
  return (value >= 1440 ? '次日 ' : '') + [Math.floor(value / 60) % 24, value % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
export function ruleFor(kind?: string) {
  if (kind === 'SCHEDULE' || kind === 'ADJUST') return 'SHIFT';
  if (kind === 'LEAVE' || kind === 'ROLL_CALL') return kind;
  return undefined;
}
export function inputKeys(mode: Mode, kind?: string) {
  if (mode === 'rule')
    return [
      'kind',
      'name',
      ...(kind === 'SHIFT'
        ? ['startMinute', 'endMinute', 'breakMinutes', 'tolerance']
        : kind === 'ROLL_CALL'
        ? ['startMinute']
        : kind === 'LEAVE'
        ? ['paid']
        : []),
      'disabledFlag',
      'remark',
    ];
  const keys = ['kind', 'employeeId', 'day'];
  if (ruleFor(kind)) keys.push('ruleId');
  if (kind === 'SCHEDULE') keys.push('weekMask');
  if (['CLOCK', 'CORRECTION', 'LEAVE', 'OVERTIME'].includes(kind ?? '')) keys.push('startMinute', 'endMinute');
  if (kind === 'ROLL_CALL') keys.push('present');
  if (kind === 'OUTSIDE' || kind === 'APPLY') keys.push('position');
  if (kind === 'APPLY') keys.push('headcount');
  if (kind === 'INSURANCE') keys.push('amount');
  return [...keys, 'remark'];
}
export function available(action: Action, row: Attendance) {
  if (action === 'approval' || action === 'rejection') return row.status === 'PENDING';
  if (action === 'reversal') return row.status === 'APPROVED';
  if (action === 'cancellation') return row.status === 'PENDING' || row.status === 'REJECTED';
  return row.status === 'REJECTED' || row.status === 'CANCELLED' || (row.status === 'APPROVED' && row.kind === 'OUTSIDE');
}
