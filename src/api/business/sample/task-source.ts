import { canQueryItem } from '../product/item/item-stage';
import type { DocumentRow, Line } from './sample-api';

type Access = {
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
};

// 只接受接口回显的十进制字符串主键，不能从标签、条码或行号生成。
export function taskId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}
function named(value: unknown) {
  return typeof value === 'string' && !!value.trim();
}
export function hasOrderLine(row: Line) {
  return taskId(row.orderLineId) && named(row.orderLineName);
}
export function hasTaskReference(row: Line) {
  return ['orderLineId', 'orderLineName', 'scheduleLineId', 'scheduleLineName'].some((key) => row[key] != null);
}
export function completeTask(row: Line) {
  return hasOrderLine(row) && taskId(row.scheduleLineId) && named(row.scheduleLineName);
}
export function canReadOrderLine(user: Access) {
  return canQueryItem(user) && user.hasPermission('sample:order:query') &&
    ['number', 'status', 'styleId', 'lines', 'color', 'size', 'quantity'].every((key) => user.canViewField('sampleOrder', key)) &&
    ['code', 'name', 'colors', 'sizes'].every((key) => user.canViewField('productItem', key));
}
export function canReadScheduleLine(user: Access, progress: boolean) {
  const target = progress ? 'sampleProgress' : 'sampleCapacity';
  return ['sourceId', 'employeeId', 'orderLineId', 'scheduleLineId', 'lines'].every((key) => user.canViewField(target, key)) &&
    canReadOrderLine(user) && user.hasPermission('sample:schedule:query') && user.hasPermission('system:user:query') &&
    user.canViewField('systemUser', 'realName') &&
    ['number', 'status', 'sourceId', 'lines', 'employeeId', 'quantity', 'orderLineId'].every((key) => user.canViewField('sampleSchedule', key)) &&
    (!progress || (user.hasPermission('support:dict:query') && user.canViewField('sampleSchedule', 'nodeId') && user.canViewField(target, 'nodeId')));
}

// 无键历史行保留原状。只有新任务、改变来源或实际派工信息时才要求显式绑定。
export function needsOrderLine(row: Line, before: Line | undefined, draft: DocumentRow, old?: DocumentRow) {
  return !before || !!before.orderLineId || draft.sourceId !== old?.sourceId || draft.repairReviewId !== old?.repairReviewId ||
    ['repairLineId', 'employeeId', 'nodeId', 'quantity'].some((key) => row[key] !== before[key]);
}

// 仅合计当前草稿，跨排期占用和返修批次限量由服务端持锁核对。重复色码也以真实样单行区分。
export function nodeTotals(lines: Line[]) {
  const totals = new Map<string, bigint>();
  for (const row of lines) {
    if (!hasOrderLine(row) || !row.nodeId || !/^[1-9]\d{0,17}$/.test(String(row.quantity ?? ''))) continue;
    const key = String(row.orderLineId) + '/' + String(row.nodeId);
    totals.set(key, (totals.get(key) ?? 0n) + BigInt(String(row.quantity)));
  }
  return totals;
}
