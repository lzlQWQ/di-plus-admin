import type { Hours, HoursDraft, HoursInput } from '/@/api/business/workpay/hours/hours-model';
import { type HoursAction, hoursStates, transitions } from '/@/constants/business/workpay/hours/hours-const';

export const resource = 'workHours';
export const title = '计时工单';
export const labels = {
  number: '计时单号',
  status: '状态',
  employeeId: '计时员工',
  workDate: '计时日期',
  dispatchId: '来源派工',
  planId: '裁剪计划',
  operationId: '生产工序',
  taskName: '计时事项',
  quantity: '完成件数',
  startTime: '开始时间',
  endTime: '结束时间',
  manualHours: '手填小时',
  hours: '核定工时',
  price: '计时单价',
  amount: '计时金额',
  remark: '计时说明',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export type Field = keyof typeof labels;
export const fields = Object.keys(labels) as Field[];
export const audit: Field[] = ['createBy', 'createTime', 'updateBy', 'updateTime'];
export const writableFields: Field[] = ['taskName', 'quantity', 'startTime', 'endTime', 'manualHours', 'price', 'remark'];
export const required: Field[] = ['employeeId', 'workDate', 'price'];
export const searchable: Field[] = ['number'];
export type Origin = 'manual' | 'plan' | 'dispatch';
export const kindOf = (row?: HoursDraft): Origin => row?.dispatchId ? 'dispatch' : row?.planId ? 'plan' : 'manual';

interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function access(user: Rights) {
  const can = (action: string) => user.permissionsReady && user.hasPermission('workpay:hours:query') &&
    user.hasPermission('workpay:hours:' + action);
  const field = (key: Field) => can('query') && user.canViewField(resource, key);
  const view = (key: Field) => field(key) && (!['startTime', 'endTime', 'manualHours', 'amount'].includes(key) || field('hours')) &&
    (key !== 'amount' || field('price'));
  const write = (key: Field, row?: Hours) =>
    (writableFields.includes(key) || (!row && ['employeeId', 'workDate', 'planId', 'operationId', 'dispatchId'].includes(key))) &&
    (!row || row.status === 'DRAFT') && view(key) && can(row ? 'update' : 'add') &&
    user.canEditField(resource + (row ? '' : 'Create'), key);
  const employee = () => user.hasPermission('personnel:employee:query') && user.canViewField('personnelEmployee', 'name');
  const plan = () => ['cutting:plan:query', 'mps:order:query', 'process:operation:query'].every((key) => user.hasPermission(key)) &&
    ['mpsLineId', 'quantity', 'status', 'actualQty', 'number'].every((key) => user.canViewField('cuttingPlan', key)) &&
    user.canViewField('processOperation', 'name') && view('planId') && view('operationId') && view('taskName') && write('quantity');
  const choices = () => [
    ...(write('taskName') ? [{ value: 'manual', label: '独立事项' }] : []),
    ...(plan() && write('planId') && write('operationId') ? [{ value: 'plan', label: '裁剪计划' }] : []),
    ...(plan() && write('dispatchId') && user.hasPermission('dispatch:job:query') &&
      ['number', 'status', 'employeeId', 'quantity', 'ticketId', 'processId'].every((key) => user.canViewField('dispatchJob', key))
      ? [{ value: 'dispatch', label: '签收派工' }] : []),
  ];
  const add = () => employee() && required.every((key) => write(key)) && view('hours') && view('amount') &&
    (write('manualHours') || (write('startTime') && write('endTime'))) && !!choices().length;
  const permitted = (action: 'update' | HoursAction, row?: Hours | null) =>
    !!row?.id && Number.isSafeInteger(row.version) && employee() && can(action) && view('status') && view('employeeId') &&
    view('workDate') && view('hours') && view('taskName') && (action === 'update' ? row.status === 'DRAFT'
      : view('number') && transitions.some((item) => item.key === action && item.from === row.status) &&
        (!['finance', 'unfinance'].includes(action) || (view('price') && view('amount'))));
  return { can, view, write, employee, choices, add, permitted };
}

export function display(row: HoursDraft, key: Field) {
  if (key === 'employeeId') return row.employeeName || '—';
  if (key === 'planId') return row.planNumber || '—';
  if (key === 'operationId') return row.operationName || '—';
  if (key === 'dispatchId') return row.dispatchNumber || '—';
  if (key === 'status') return hoursStates.find((item) => item.value === row.status)?.desc ?? '—';
  if (key === 'createBy') return row.createByName || '—';
  if (key === 'updateBy') return row.updateByName || '—';
  return String(row[key] ?? '—');
}

// 新建明示来源，编辑时只发送有权且已变化的业务值。起止时间与手填工时切换时须显式清除原模式。
export function changes(draft: HoursDraft, original: Hours | undefined, writable: (key: Field) => boolean, origin: Origin) {
  const values: HoursInput = {};
  const keys = ['taskName', 'quantity', 'startTime', 'endTime', 'manualHours', 'price', 'remark'] as const;
  if (!original) {
    if (writable('employeeId') && draft.employeeId) values.employeeId = draft.employeeId;
    if (writable('workDate') && draft.workDate) values.workDate = draft.workDate;
    if (origin === 'plan') {
      if (writable('planId') && draft.planId) values.planId = draft.planId;
      if (writable('operationId') && draft.operationId) values.operationId = draft.operationId;
    } else if (origin === 'dispatch' && writable('dispatchId') && draft.dispatchId) values.dispatchId = draft.dispatchId;
  }
  for (const key of keys) {
    if (!writable(key) || (key === 'taskName' && origin !== 'manual') || (key === 'quantity' && origin === 'manual')) continue;
    const normalized = (value: typeof draft[typeof key]) => typeof value === 'string' ? value.trim() || null : value ?? null;
    const value = normalized(draft[key]);
    if (value !== normalized(original?.[key])) Object.assign(values, { [key]: value });
  }
  return values;
}
