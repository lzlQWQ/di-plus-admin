import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';
import type { CapacitySource } from '/@/api/business/personnel/personnel-model';
import type { ScheduleTeamDay } from '/@/api/business/supply/schedule/schedule-api';
import { displayDecimal } from '/@/lib/decimal';
import { laborLimit, scheduleAccess } from '/@/views/business/supply/schedule/access';

export type PlanMode = 'standard' | 'schedule';
export interface PlanContext {
  mode: PlanMode;
  teamId?: Id;
  teamName?: string;
  workDate?: string;
}

/** 两个操作只共享来源读权，刷新产线无需日人力修改权。 */
export function planAccess(user: Parameters<typeof scheduleAccess>[0], mode: PlanMode) {
  if (!user.permissionsReady || !user.hasPermission('personnel:capacity:query') || !user.hasPermission('personnel:team:query')) return false;
  const sourceFields = ['teamId', 'workDate', 'people', 'hours', 'extraPeople', 'extraHours', 'personHours'];
  if (!sourceFields.every((key) => user.canViewField('personnelCapacity', key))) return false;
  if (!['name', 'disabled', mode === 'standard' ? 'hours' : 'scheduled'].every((key) => user.canViewField('personnelTeam', key))) return false;
  if (mode === 'standard') {
    return (
      user.hasPermission('personnel:capacity:applyStandards') &&
      user.hasPermission('personnel:capacity:update') &&
      user.canEditField('personnelCapacity', 'hours')
    );
  }
  const { workload } = scheduleAccess(user);
  return user.hasPermission('supply:schedule:refreshTeam') && (workload(true) || workload(false));
}

/** 既有日人力和带版本的目标配置均留在原行，筛选后只提交命中行。 */
export interface PlanRow {
  source: CapacitySource;
  target?: ScheduleTeamDay['target'];
  workDate: string;
  status: string;
  blocked: boolean;
  origin: string;
  workers: number;
  hours: string;
  extraHours: string;
  personHours: string;
  regularPersonHours?: string;
  extraPersonHours?: string;
  nextHours?: string;
  nextTotal?: string;
  shiftHours?: string;
  currentLimit?: string;
  nextLimit?: string;
  currentMinutes?: string;
  calendar?: string;
}

function daily(source: CapacitySource) {
  return {
    source,
    workDate: source.workDate,
    workers: source.people + source.extraPeople,
    hours: displayDecimal(source.hours),
    extraHours: displayDecimal(source.extraHours),
    personHours: displayDecimal(source.personHours),
    origin: source.inheritHours ? '继承班组' : '手工固定',
  };
}

/** 不以工时数值推断手工来源，超时不能勾选。 */
export function standardRow(source: CapacitySource): PlanRow {
  const row = daily(source);
  if (source.inheritHours !== true) return { ...row, status: '保留手工工时', blocked: true };
  if (source.teamHours == null) return { ...row, status: '标准不可用', blocked: true };
  const next = new Decimal(source.teamHours);
  const total = next.plus(source.extraHours);
  const unchanged = next.eq(source.hours);
  const exceeds = total.gt(24);
  return {
    ...row,
    nextHours: displayDecimal(source.teamHours),
    nextTotal: exceeds ? undefined : displayDecimal(total.times(row.workers).toFixed()),
    status: exceeds ? '超过 24 小时' : unchanged ? '与标准一致' : '可应用',
    blocked: unchanged || exceeds,
  };
}

/** 只按已保存的人力和用户填写的每件分钟换算产能，工作日性质仍由日历控制。 */
export function scheduleRow(day: ScheduleTeamDay, minutes: string | null | undefined, canWrite: (adding: boolean) => boolean): PlanRow {
  const { source, target, linked } = day;
  const row = daily(source);
  const shift = new Decimal(source.hours).plus(source.extraHours);
  const shiftHours = shift.toFixed();
  // 同一人数口径乘原日人力分项，保留完整小数，不用件数或当前班组标准反推。
  const regular = new Decimal(source.hours).times(row.workers);
  const extra = new Decimal(source.extraHours).times(row.workers);
  const saved = target?.laborHours;
  const splitChanged = saved?.regular != null && saved.extra != null &&
    (!regular.eq(saved.regular) || !extra.eq(saved.extra));
  const nextLimit = laborLimit({ workers: row.workers, shiftHours, minutesPerPiece: minutes ?? undefined });
  let reason = '';
  if (!target || target.bizDate !== source.workDate || target.occupied == null || (target.id != null && target.version == null)) {
    reason = '请重新预览';
  } else if (!canWrite(target.id == null)) reason = '无维护权限';
  else if (new Decimal(target.occupied).gt(0)) reason = '已有排产';
  else if (target.id != null && !linked) reason = '保留独立设置';
  else if (row.workers > 99999) reason = '人数超过上限';
  else if (shift.gt(24) || !shift.times(row.workers).eq(source.personHours)) reason = '请核对日人力';
  else if (nextLimit == null) reason = '请填写单件分钟';
  else if (
    target.workers === row.workers &&
    target.shiftHours != null &&
    shift.eq(target.shiftHours) &&
    target.minutesPerPiece != null &&
    new Decimal(target.minutesPerPiece).eq(minutes!) &&
    !splitChanged
  )
    reason = '与产线一致';
  return {
    ...row,
    target,
    shiftHours: displayDecimal(shiftHours),
    regularPersonHours: displayDecimal(regular.toFixed()),
    extraPersonHours: displayDecimal(extra.toFixed()),
    calendar: target?.working ? '工作' : '休息',
    currentLimit: target?.capacity == null ? '未设置' : displayDecimal(target.capacity),
    currentMinutes: target?.minutesPerPiece == null ? undefined : displayDecimal(target.minutesPerPiece),
    nextLimit,
    blocked: !!reason,
    status: reason || (target.id ? '可刷新' : '可新增'),
  };
}

/** 本地表头筛选或授权变化后，禁止夹带隐藏、未勾选、已保护的日期。 */
export function chosenDays(rows: PlanRow[], keys: string[], visible: Set<string>) {
  const picked = new Set(keys);
  return rows.filter((row) => !row.blocked && visible.has(row.workDate) && picked.has(row.workDate));
}

/** 请求体只提交来源和版本，人数、日期、合计、产能由后端复核并计算。 */
export function sourceKey(row: PlanRow) {
  const { id, version } = row.source;
  return { id, version };
}

export function targetKey(row: PlanRow) {
  return { source: sourceKey(row), id: row.target?.id, version: row.target?.version };
}
