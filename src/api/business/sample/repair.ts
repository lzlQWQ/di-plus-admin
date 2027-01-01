import { getRequest, postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { DocumentRow, Line, Option } from './sample-api';
import { hasOrderLine } from './task-source';

/** 按所选人员顺序均分整件，余量依次分配，第一行保留原行键及动态值。 */
export function distributeTask(task: Line, group: string, people: Option[]): Line[] | undefined {
  const quantity = String(task.quantity ?? '');
  if (!hasOrderLine(task) || !group.trim() || !task.nodeId || !task.startDate || !task.endDate || !/^[1-9]\d{0,17}$/.test(quantity)) return;
  if (!people.length || new Set(people.map((person) => person.id)).size !== people.length || people.some((person) => !person.id)) return;
  const count = BigInt(people.length);
  const total = BigInt(quantity);
  if (total < count) return;
  const shared = {
    teamName: group.trim(),
    orderLineId: task.orderLineId,
    orderLineName: task.orderLineName,
    nodeId: task.nodeId,
    nodeName: task.nodeName,
    startDate: task.startDate,
    endDate: task.endDate,
    ...(task.repairLineId ? { repairLineId: task.repairLineId, repairLineName: task.repairLineName } : {}),
  };
  return people.map((person, index) => ({
    ...(index === 0 ? task : {}),
    ...shared,
    employeeId: person.id,
    employeeName: person.label,
    quantity: String(total / count + (BigInt(index) < total % count ? 1n : 0n)),
  }));
}

export const primaryEvidence = ['reviewImageId', 'pointX', 'pointY', 'annotation'];
export const extraPhotos = ['reviewImage2Id', 'reviewImage3Id', 'reviewImage4Id'];
export const evidenceKeys = [...primaryEvidence, ...extraPhotos];
export type PlanDates = { startDate: string; endDate: string };
type Task = { nodeId: string; employeeId: string; days: number; repairLineId?: string };
interface Request {
  useWorkday?: boolean;
  scheduleId?: string;
  sourceId: string;
  repairReviewId?: string;
  startDate: string;
  tasks: Task[];
}
export function previewPlan(params: Request) {
  return postRequest('/admin/sample/schedule/plans', params) as unknown as Promise<ResponseModel<PlanDates[]>>;
}

// 每次报工保留真实行主键和本次件数。单号、业务日或原行序缺失时不推算。
export interface ProgressReport {
  id: Id;
  date?: string | null;
  number?: string | null;
  seq?: number | null;
  quantity: string;
}

/** 已审样单的可见计划与报工对照，件数达成率不代替手工登记的生产进度。 */
export interface ProgressRow {
  id: Id;
  orderLineName?: string;
  scheduleLineName?: string;
  nodeName: string;
  employeeName: string;
  startDate?: string;
  endDate?: string;
  plannedQuantity: string;
  reportedQuantity: string;
  lastReportDate?: string;
  attainment?: string;
  overdue: boolean;
  reports?: ProgressReport[];
}

/** 不传开关时按原接口只取汇总。显式切换到报工明细后重新复核可见的来源。 */
export function trackProgress(id: Id, details = false) {
  return (details
    ? getRequest(`/admin/sample/schedule/orders/${id}/progress`, { details: true })
    : getRequest(`/admin/sample/schedule/orders/${id}/progress`)) as unknown as Promise<ResponseModel<ProgressRow[]>>;
}

/** 三个入口核对同一授权交集，报工、排期、人员任一来源撤权都收回跟踪。 */
export function canTrackProgress(user: { hasPermission(code: string): boolean; canViewField(resource: string, field: string): boolean }, details = false) {
  const required = ['status', 'sourceId', 'lines', 'nodeId', 'employeeId', 'quantity'];
  return (
    ['sample:progress:track', 'sample:progress:query', 'sample:schedule:query', 'sample:order:query', 'system:user:query', 'support:dict:query'].every((key) =>
      user.hasPermission(key)
    ) &&
    (!details || user.canViewField('sampleProgress', 'number')) &&
    user.canViewField('systemUser', 'realName') &&
    ['number', 'status'].every((key) => user.canViewField('sampleOrder', key)) &&
    [...required, 'startDate', 'endDate'].every((key) => user.canViewField('sampleSchedule', key)) &&
    [...required, 'date'].every((key) => user.canViewField('sampleProgress', key))
  );
}

/** 只带入重新复核过的来源与问题，目标排期不复制评审的主键、人员、敏感字段或附件。 */
export function repairSeed(fresh: DocumentRow, selected: DocumentRow, carryLine = false): DocumentRow | undefined {
  if (
    !fresh.id ||
    fresh.id !== selected.id ||
    fresh.version !== selected.version ||
    fresh.status !== 'APPROVED' ||
    fresh.result !== '返修' ||
    !fresh.number ||
    !fresh.sourceId ||
    !fresh.lines?.length ||
    fresh.lines.some((line) => !line.id || !line.part || !line.issue)
  )
    return;
  return {
    sourceId: fresh.sourceId,
    sourceName: fresh.sourceName,
    repairReviewId: fresh.id,
    repairReviewName: fresh.number,
    lines: fresh.lines.map((row) => ({
      repairLineId: row.id,
      repairLineName: [row.part, row.issue].join(' · '),
      ...(carryLine && hasOrderLine(row) ? { orderLineId: row.orderLineId, orderLineName: row.orderLineName } : {}),
    })),
  };
}

export function planRequest(draft: DocumentRow, startDate: string, days: (number | null)[], useWorkday = false): Request | string {
  if (typeof draft.sourceId !== 'string' || !draft.sourceId) return '请先选择样品订单';
  if (!startDate) return '请选择起排日期';
  if (!draft.lines?.length || days.length !== draft.lines.length || days.length > 500) return '排期明细须为 1 至 500 行';
  const tasks: Task[] = [];
  for (const [index, line] of draft.lines.entries()) {
    const duration = days[index];
    if (typeof line.employeeId !== 'string' || !line.employeeId || typeof line.nodeId !== 'string' || !line.nodeId) {
      return '请先在第 ' + (index + 1) + ' 行选择人员和节点';
    }
    if (!duration || !Number.isInteger(duration) || duration < 1 || duration > 365) return '第 ' + (index + 1) + ' 行的工期应为 1 至 365 天的整数';
    if (line.repairLineId && !draft.repairReviewId) return '返修意见缺少评审来源，请重新选择';
    tasks.push({ employeeId: line.employeeId, nodeId: line.nodeId, days: duration, repairLineId: line.repairLineId as string | undefined });
  }
  return {
    scheduleId: draft.id,
    sourceId: draft.sourceId,
    repairReviewId: draft.repairReviewId as string | undefined,
    startDate,
    tasks,
    ...(useWorkday ? { useWorkday: true } : {}),
  };
}

export const validCoordinate = (value: string) => /^\d{1,3}(?:\.\d{1,2})?$/.test(value) && Number(value) <= 100;
export const percent = (offset: number, size: number) => String(Math.min(100, Math.max(0, Math.round((offset * 10000) / size) / 100)));
export function evidenceError(hasImage: boolean, x: string, y: string, note: string) {
  if (!hasImage && (x || y || note.trim())) return '请先上传评审图片';
  if ((x || y) && (!validCoordinate(x) || !validCoordinate(y))) return '请在图片上点选问题位置，或填写 0 至 100 的横纵百分比，最多两位小数';
  if ((x || y) && !note.trim()) return '请为标记点填写批注';
  if (note.trim().length > 300) return '批注不能超过 300 字';
}
