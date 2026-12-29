import type { Action, Dispatch, Status } from '/@/api/business/dispatch/dispatch-model';
import { useUserStore } from '/@/store/modules/system/user';

export const resource = 'dispatchJob';
export const statuses: Record<Status, string> = {
  DRAFT: '计划中',
  APPROVED: '待主管确认',
  READY: '待上线',
  ONLINE: '生产中',
  OFFLINE: '已下线',
  PENDING: '交接待收',
  RECEIVED: '已签收',
  REWORK: '返工中',
  CANCELLED: '已取消',
};
export const actions: Record<Action, string> = {
  approve: '派工审核',
  revoke: '撤销审核',
  confirm: '主管确认',
  unconfirm: '撤销主管确认',
  online: '扫码上线',
  offline: '扫码下线',
  supplement: '补录上下线',
  adjust: '数量调整',
  handover: '交接送出',
  receive: '待收签收',
  rework: '发起返工',
  repair: '完成返工',
  reverse: '冲销',
  cancel: '取消派工',
};
export const transitions: Record<Status, Action[]> = {
  DRAFT: ['approve', 'cancel'],
  APPROVED: ['confirm', 'revoke'],
  READY: ['online', 'supplement', 'unconfirm'],
  ONLINE: ['offline', 'reverse'],
  OFFLINE: ['handover', 'adjust', 'rework', 'reverse'],
  PENDING: ['receive', 'reverse'],
  RECEIVED: ['reverse'],
  REWORK: ['repair', 'reverse'],
  CANCELLED: [],
};
export const columns = [
  'number',
  'status',
  'planDate',
  'ticketNumber',
  'processName',
  'employeeName',
  'planQuantity',
  'quantity',
  'onlineAt',
  'offlineAt',
  'receiverName',
  'sentAt',
  'receivedAt',
  'reworkQuantity',
  'reason',
  'remark',
  'createTime',
  'updateTime',
];
export const labels: Record<string, string> = {
  number: '派工单号',
  status: '派工状态',
  planDate: '计划日期',
  ticketNumber: '工票号',
  processName: '工序名称',
  employeeName: '派工员工姓名',
  planQuantity: '日计划件数',
  quantity: '实际件数',
  onlineAt: '上线时间',
  offlineAt: '下线时间',
  receiverName: '接收员工姓名',
  sentAt: '交接发出时间',
  receivedAt: '交接签收时间',
  reworkQuantity: '本次返工件数',
  reason: '最近操作原因',
  remark: '计划备注',
  createTime: '创建时间',
  updateTime: '更新时间',
  ticketId: '裁剪工票',
  processId: '生产工序',
  employeeId: '派工员工',
  receiverId: '接收员工',
  scanCode: '扫描码',
};
export const references: Record<string, string> = {
  ticketNumber: 'ticketId',
  processName: 'processId',
  employeeName: 'employeeId',
  receiverName: 'receiverId',
};
export const createKeys = ['ticketId', 'processId', 'employeeId', 'planDate', 'planQuantity', 'remark'];
export const actionKeys: Partial<Record<Action, string[]>> = {
  online: ['scanCode'],
  offline: ['scanCode', 'quantity'],
  supplement: ['onlineAt', 'offlineAt', 'quantity', 'reason'],
  adjust: ['quantity', 'reason'],
  handover: ['receiverId'],
  rework: ['reworkQuantity', 'reason'],
  reverse: ['reason'],
};

export function useDispatchAccess() {
  const user = useUserStore();
  const can = (key: string) => user.hasPermission('dispatch:job:' + key);
  const view = (key: string) => user.canViewField(resource, references[key] || key);
  const write = (key: string, create = false) => view(key) && user.canEditField(create ? 'dispatchJobCreate' : resource, key);
  const sources = () =>
    ['cutting:plan:query', 'process:operation:query', 'personnel:employee:query', 'mps:order:query'].every((key) => user.hasPermission(key)) &&
    user.canViewField('processOperation', 'name') &&
    user.canViewField('personnelEmployee', 'name') &&
    ['ticketNo', 'ticketQty', 'ticketStatus', 'tickets', 'status', 'mpsLineId'].every((key) => user.canViewField('cuttingPlan', key)) &&
    ['number', 'status', 'productionLineId', 'quantity'].every((key) => user.canViewField('mpsOrder', key));
  const allowed = (row: Partial<Dispatch>, action: Action) => {
    if (!row.status || !can('query') || !sources() || !can(action) || !view('status') || !transitions[row.status]?.includes(action)) return false;
    if (['online', 'offline'].includes(action) && (!view('ticketId') || !view('number'))) return false;
    if (['offline', 'supplement', 'adjust'].includes(action) && !view('planQuantity')) return false;
    if (['handover', 'receive', 'rework'].includes(action) && !view('quantity')) return false;
    if (action === 'receive' && !view('receiverId')) return false;
    if (action === 'repair' && !view('reworkQuantity')) return false;
    return (actionKeys[action] ?? []).every((key) => key === 'scanCode' || write(key));
  };
  return { user, can, view, write, sources, allowed };
}

// 按动作限定请求字段，不能回传未授权或未变化的原单属性。
export function payload(draft: Record<string, unknown>, row: Dispatch | undefined, action: Action | undefined, writable: (key: string) => boolean) {
  const body: Record<string, unknown> = row ? { id: row.id, version: row.version } : {};
  const keys = action ? actionKeys[action] ?? [] : row ? createKeys.slice(2) : createKeys;
  for (const key of keys) {
    if (key !== 'scanCode' && !writable(key)) continue;
    const value = draft[key] === '' || draft[key] == null ? null : draft[key];
    if (!action && value === (row?.[key as keyof Dispatch] ?? null)) continue;
    body[key] = value;
  }
  return body;
}
