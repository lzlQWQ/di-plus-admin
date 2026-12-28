import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Order } from '/@/api/business/order/order-api';
import { BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM } from '/@/constants/support/message-const';

export const taskPath = '/business/tasks/list';
export const states = { PENDING: '待接收', ACCEPTED: '已接收', COMPLETED: '已完成', CANCELLED: '已撤销' };
export const colors = { PENDING: 'gold', ACCEPTED: 'processing', COMPLETED: 'success', CANCELLED: 'default' };
export const actions = { receive: '接收', complete: '完成', assign: '改派', remind: '催办', cancel: '撤销' };
export type Action = keyof typeof actions;
export const commands = Object.keys(actions) as Action[];
export const labels = {
  number: '任务单号',
  status: '任务状态',
  title: '任务名称',
  productionId: '生产订单',
  milestoneId: '周期节点',
  assigneeId: '责任人',
  dueDate: '截止日期',
  overdue: '逾期',
  remark: '任务说明',
  receivedAt: '接收时间',
  completedAt: '完成时间',
  result: '完成说明',
  remindCount: '催办次数',
  lastRemindAt: '最后催办时间',
  cancelReason: '撤销原因',
  cancelledAt: '撤销时间',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '修改人',
  updateTime: '修改时间',
};
export type Field = keyof typeof labels;
export const fields = Object.keys(labels) as Field[];
export const displayKey: Partial<Record<Field, keyof Task>> = {
  productionId: 'productionNo',
  milestoneId: 'nodeName',
  assigneeId: 'assigneeName',
  createBy: 'createByName',
  updateBy: 'updateByName',
};

export interface Task {
  id: Id;
  version: number;
  number?: string;
  status?: keyof typeof states;
  productionId?: Id;
  productionNo?: string;
  milestoneId?: Id;
  nodeName?: string;
  title?: string;
  assigneeId?: Id;
  assigneeName?: string;
  dueDate?: string;
  overdue?: boolean;
  mine?: boolean;
  manageable?: boolean;
  remark?: string;
  result?: string;
  receivedAt?: string;
  completedAt?: string;
  remindCount?: number;
  lastRemindAt?: string;
  cancelReason?: string;
  cancelledAt?: string;
  createBy?: Id;
  createByName?: string;
  createTime?: string;
  updateBy?: Id;
  updateByName?: string;
  updateTime?: string;
  extensions?: Record<string, string[]>;
}
export interface TaskQuery extends PageParamModel {
  number?: string;
  productionId?: Id;
  status?: string;
  dueStart?: string;
  dueEnd?: string;
  mine?: boolean;
  overdue?: boolean;
  extensionFilter?: string;
}
interface Rights {
  id: Id;
  permissionsReady: boolean;
  hasPermission: (p: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}
export const ongoing = (row: Task) => row.status === 'PENDING' || row.status === 'ACCEPTED';
export const activeSource = (row?: Order) =>
  !!row?.id && (row.status === 'APPROVED' || row.status === 'FINANCED') && row.adjustmentStatus !== 'PENDING';
export function taskAccess(user: Rights) {
  const can = (op: string) => user.permissionsReady && user.hasPermission('order:task:query') && user.hasPermission('order:task:' + op);
  const order = (key: string) => user.hasPermission('order:productionorder:query') && user.canViewField('productionOrder', key);
  const approval = () => can('query') && user.hasPermission('order:productionorder:approve') && order('status') && order('orderNo');
  function view(key: Field): boolean {
    if (!can('query') || !user.canViewField('orderTask', key)) return false;
    if (key === 'productionId') return ['orderNo', 'status', 'adjustmentStatus'].every(order);
    if (key === 'milestoneId') return view('productionId') && order('milestones') && user.canViewField('productionOrderMilestone', 'nodeName');
    if (key === 'assigneeId') return user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName');
    if (key === 'overdue') return view('status') && view('dueDate');
    return true;
  }
  const write = (key: Field, creating = false) => view(key) && user.canEditField(creating ? 'orderTaskCreate' : 'orderTask', key);
  const canSelect = () => can('add') && can('assign') && view('status') && write('productionId', true);
  const create = () => canSelect() && (['title', 'assigneeId', 'dueDate'] as Field[]).every((key) => write(key, true));
  const manage = (row: Task) => row.manageable === true && view('productionId') && !!row.productionId;
  const edit = (row: Task) => can('update') && view('status') && manage(row) && ongoing(row);
  const authorized = (op: Action) => {
    if (!can(op) || !view('status')) return false;
    if (op === 'receive' || op === 'complete') return true;
    if (!view('productionId')) return false;
    if (op === 'assign') return write('assigneeId');
    if (op === 'cancel') return write('cancelReason');
    return view('assigneeId');
  };
  const allowed = (row: Task, op: Action) => {
    if (!row.id || row.version == null || !authorized(op) || !ongoing(row)) return false;
    if (op === 'receive' || op === 'complete') {
      const mine = row.mine ?? (!!user.id && row.assigneeId === user.id);
      return mine && row.status === (op === 'receive' ? 'PENDING' : 'ACCEPTED');
    }
    return manage(row) && (op !== 'remind' || !!row.assigneeId);
  };
  return { can, view, write, approval, canSelect, create, edit, authorized, allowed };
}
export function taskId(input: unknown): Id | undefined {
  return typeof input === 'string' && /^[1-9]\d{0,18}$/.test(input) ? input : undefined;
}
export function messageLink(type?: number, dataId?: Id) {
  const id = taskId(dataId);
  if (type === BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM.ORDER_TASK.value && id) return { path: taskPath, query: { taskId: id } };
}
export function taskPatch(draft: Partial<Task>, original: Task | undefined, access: ReturnType<typeof taskAccess>) {
  if (original ? !access.edit(original) : !access.create()) return;
  const body: Record<string, unknown> = original ? { id: original.id, version: original.version } : {};
  const keys: Field[] = ['title', 'dueDate', 'remark'];
  if (!original) keys.push('productionId', 'milestoneId', 'assigneeId');
  for (const key of keys) {
    if (!access.write(key, !original)) continue;
    const value = draft[key];
    const next = typeof value === 'string' ? value.trim() : value ?? '';
    const before = original?.[key];
    if (original && next === (typeof before === 'string' ? before.trim() : before ?? '')) continue;
    if (next !== '' || original) body[key] = next;
  }
  return body;
}
export interface ActionFields {
  assigneeId?: Id;
  result?: string;
  cancelReason?: string;
}
export function actionPatch(row: Task, op: Action, input: ActionFields, access: ReturnType<typeof taskAccess>) {
  if (!access.allowed(row, op)) return;
  const body: Record<string, unknown> = { id: row.id, version: row.version };
  if (op === 'assign') {
    if (!input.assigneeId || row.assigneeId === input.assigneeId) return;
    body.assigneeId = input.assigneeId;
  }
  if (op === 'cancel') {
    if (!input.cancelReason?.trim()) return;
    body.cancelReason = input.cancelReason.trim();
  }
  if (op === 'complete' && access.write('result') && input.result?.trim()) body.result = input.result.trim();
  return body;
}
