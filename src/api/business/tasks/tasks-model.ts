import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Kind, Order } from '/@/api/business/order/order-api';
import { BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM, BUSINESS_MESSAGE_CHANNEL_ENUM } from '/@/constants/support/message-const';
import { access as progressAccess } from '/@/api/business/progress/progress-model';

export const taskPath = '/business/tasks/list';
export interface ApprovalHistory {
  revision: number;
  version: number;
  retryable: boolean;
  restartable: boolean;
  pending: boolean;
  records: { revision: number; action: string; opinion?: string; createTime?: string; copyUserName?: string }[];
}
export const decisions = { approve: '同意', reject: '驳回', restart: '重启审批', retry: '重试审核写回', copy: '抄送' };
export type Decision = keyof typeof decisions;
export interface TaskTransfer {
  productionId: Id;
  warehouseId: Id;
  warehouseName: string;
  reports: { value: string; label: string; [key: string]: unknown }[];
}
export const states = { PENDING: '待接收', ACCEPTED: '已接收', COMPLETED: '已完成', CANCELLED: '已撤销' };
export const colors = { PENDING: 'gold', ACCEPTED: 'processing', COMPLETED: 'success', CANCELLED: 'default' };
export const actions = { receive: '接收', complete: '完成', assign: '改派', remind: '催办', cancel: '撤销' };
export type Action = keyof typeof actions;
export type BatchAction = Extract<Action, 'receive' | 'complete' | 'remind'>;
export const batchAction = (op: Action): op is BatchAction => op === 'receive' || op === 'complete' || op === 'remind';
const approvalKinds: Kind[] = ['productionOrder', 'fabricRequisition', 'accessoryRequisition', 'fabricPurchase', 'accessoryPurchase'];
export const commands = Object.keys(actions) as Action[];
export const labels = {
  number: '任务单号',
  status: '任务状态',
  title: '任务名称',
  productionId: '生产订单',
  warehouseId: '办理仓库',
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
  warehouseId: 'warehouseName',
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
  warehouseId?: Id;
  warehouseName?: string;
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
  const approval = (kind: Kind = 'productionOrder') =>
    can('query') &&
    user.hasPermission(`order:${kind.toLowerCase()}:query`) &&
    user.hasPermission(`order:${kind.toLowerCase()}:approve`) &&
    user.canViewField(kind, 'status') &&
    user.canViewField(kind, 'orderNo');
  const approvals = () => approvalKinds.filter(approval);
  // 收件人可以仅有审批记录查看权，不能把原单审核权作为查看抄送的前提。
  const copies = () => approvalKinds.filter((kind) => approvalAccess(user, kind).visible());
  function view(key: Field): boolean {
    if (!can('query') || !user.canViewField('orderTask', key)) return false;
    if (key === 'productionId') return ['orderNo', 'status', 'adjustmentStatus'].every(order);
    if (key === 'warehouseId') return view('productionId') && user.hasPermission('basic:warehouse:query') &&
        ['code', 'name'].every((name) => user.canViewField('basicWarehouse', name));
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
  return { can, view, write, approval, approvals, copies, canSelect, create, edit, authorized, allowed };
}
export function approvalAccess(user: Rights, kind: Kind) {
  const can = (op: string) => user.permissionsReady && user.hasPermission('order:task:' + op);
  const source = (op: string) => user.hasPermission(`order:${kind.toLowerCase()}:${op}`);
  const view = (key: string) => user.canViewField('tradeApproval', key);
  const write = (key: string) => view(key) && user.canEditField('tradeApproval', key);
  const visible = () => can('query') && can('approval') && source('query') && view('action') &&
    user.canViewField(kind, 'status') && user.canViewField(kind, 'orderNo');
  function allowed(op: Decision, history?: ApprovalHistory) {
    if (!visible() || !can(op) || !history) return false;
    if (op === 'copy') return write('copyUserName') && user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName');
    if (op === 'restart') return history.restartable;
    if (op === 'retry') return history.retryable && source('approve');
    if (!history.pending) return false;
    if (op === 'reject') return source('reject') && write('opinion') && user.canViewField(kind, 'reason') && user.canEditField(kind, 'reason');
    return source('approve');
  }
  return { visible, view, write, allowed };
}
export function taskId(input: unknown): Id | undefined {
  return typeof input === 'string' && /^[1-9]\d{0,18}$/.test(input) ? input : undefined;
}
export function messageLink(type?: number, dataId?: Id) {
  const id = taskId(dataId);
  if (type === BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM.ORDER_TASK.value && id) return { path: taskPath, query: { taskId: id } };
}
// 两处收件箱只认已登记的站内信类型。新提醒不附原单，查阅资格依当前用户和来源重新计算。
export function messageTarget(user: Rights, channel: number, type: number, dataId?: Id) {
  if (!user.permissionsReady || !user.hasPermission('support:message:query') || channel !== BUSINESS_MESSAGE_CHANNEL_ENUM.MAIL.value) return;
  const task = messageLink(type, dataId);
  if (task && taskAccess(user).can('query')) return { label: '查看订单任务', to: task };
  if (dataId != null) return;
  if (type === BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM.APPROVAL_COPY.value && taskAccess(user).copies().length)
    return { label: '查看抄送我的审批记录', to: { path: taskPath, query: { copies: '1' } } };
  if (type === BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM.PURCHASE_REMINDER.value && progressAccess(user).view('replyRemindedAt'))
    return { label: '查看已催复采购明细', to: { path: '/business/progress/list', query: { reminded: '1' } } };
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
export function batchPatch(rows: Task[], op: BatchAction, result: string, access: ReturnType<typeof taskAccess>) {
  if (rows.length < 2 || rows.length > 50 || rows.some((row) => !access.allowed(row, op))) return;
  if (new Set(rows.map((row) => row.id)).size !== rows.length) return;
  if (op === 'complete' && new Set(rows.map((row) => row.nodeName)).size > 1) return;
  const tasks = rows.map(({ id, version }) => ({ id, version }));
  return op === 'complete' && access.write('result') && result.trim() ? { tasks, result: result.trim() } : { tasks };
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
