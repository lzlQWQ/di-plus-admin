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
  secondStartMinute?: number;
  secondEndMinute?: number;
  thirdStartMinute?: number;
  thirdEndMinute?: number;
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
  frozen?: boolean;
  version?: number;
  revision?: string;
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
export interface FreezeCommand {
  employeeId: Id;
  period: string;
  version: number;
  revision: string;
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
export const shiftTimes = {
  startMinute: '第一段开始',
  endMinute: '第一段结束',
  secondStartMinute: '第二段开始',
  secondEndMinute: '第二段结束',
  thirdStartMinute: '第三段开始',
  thirdEndMinute: '第三段结束',
};
export type TimeKey = keyof typeof shiftTimes;
export const timeKeys = Object.keys(shiftTimes) as TimeKey[];

export function shiftIssue(data: Partial<Attendance>) {
  const { startMinute, endMinute, secondStartMinute, secondEndMinute, thirdStartMinute, thirdEndMinute } = data;
  if (startMinute == null || endMinute == null) return '请填写第一段的开始和结束时间';
  if ((secondStartMinute == null) !== (secondEndMinute == null)) return '请完整填写第二段的开始和结束时间';
  if ((thirdStartMinute == null) !== (thirdEndMinute == null)) return '请完整填写第三段的开始和结束时间';
  if (thirdStartMinute != null && secondStartMinute == null) return '请先填写第二段班次';
  if (secondStartMinute != null && data.breakMinutes) return '多段班次以段间间隔计休息，请将休息分钟清空或设为 0';
  const intervals = [[startMinute, endMinute], [secondStartMinute, secondEndMinute], [thirdStartMinute, thirdEndMinute]];
  let last = startMinute;
  for (const [from, to] of intervals) {
    if (from == null || to == null) break;
    if (from < last) return '请按时间先后填写各段，班次时段不能重叠';
    if (to <= from) return '结束须晚于开始，跨夜请勾选次日';
    if (to - startMinute > 1440) return '班次从开始到结束不能超过 24 小时';
    if ((data.tolerance ?? 0) >= to - from) return '迟到宽限分钟须小于每段时长';
    last = to;
  }
  if ((data.breakMinutes ?? 0) >= endMinute - startMinute) return '休息分钟须小于班次时长';
}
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
        ? [...timeKeys, 'breakMinutes', 'tolerance']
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
