import { duties, dutyFor } from './crew';
import type { useUserStore } from '/@/store/modules/system/user';
import type { CuttingFields, CuttingAction, CuttingSource } from '/@/api/business/cutting/plan/plan-model';

export const resource = 'cuttingPlan';
export const actions: Record<CuttingAction, string> = {
  approve: '审核并扎包',
  unapprove: '撤审',
  void: '作废',
  split: '拆扎',
  scan: '工票扫码',
  unscan: '撤销扫码',
  exception: '登记异常卡',
  restore: '恢复异常卡',
};
export const states: Record<string, string> = {
  DRAFT: '草稿',
  APPROVED: '已审核',
  VOID: '作废',
  READY: '待扫码',
  SCANNED: '已扫码',
  EXCEPTION: '异常',
};
export const stateOptions = ['DRAFT', 'APPROVED', 'VOID'].map((value) => ({ value, desc: states[value] }));
export const labels: Record<string, string> = {
  id: '主键',
  number: '裁剪计划号',
  departmentId: '建单部门',
  mpsId: '生产制单',
  mpsLineId: '制单配码行',
  scheduleId: '来源排产',
  mpsNumber: '制单号',
  scheduleNumber: '排产单号',
  itemCode: '款号',
  color: '颜色',
  sizeName: '尺码',
  cutDate: '计划裁剪日',
  quantity: '计划件数',
  marker: '唛架号',
  markerLength: '唛架长度（米）',
  layers: '拉布层数',
  ratio: '每层件数',
  bundleSize: '每扎件数',
  remark: '备注',
  status: '计划状态',
  planId: '裁剪计划',
  batchPlans: '批量转入的配码行',
  ticketNo: '工票号',
  ticketQty: '本扎件数',
  ticketStatus: '工票状态',
  parentNo: '原扎工票号',
  reason: '异常原因',
  scanTime: '扫码时间',
  seq: '扎序',
  version: '并发版本',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '修改人',
  updateTime: '修改时间',
};
for (const duty of duties) {
  labels[duty.key] = duty.label;
  labels[duty.names] = duty.label;
}
labels.actualQty = '实裁件数';
labels.excessQty = '超裁件数';
export const editable = ['cutDate', 'quantity', 'actualQty', 'marker', 'markerLength', 'layers', 'ratio', 'bundleSize', 'remark'] as const;
export const planFields = [
  'number',
  'status',
  'mpsNumber',
  'scheduleNumber',
  'itemCode',
  'color',
  'sizeName',
  ...duties.map((duty) => duty.names),
  ...editable,
  'excessQty',
  'createTime',
  'updateTime',
];
export const cardFields = ['seq', 'ticketNo', 'ticketQty', 'ticketStatus', 'parentNo', 'reason', 'scanTime'];
export const cardAccess = ['tickets', 'ticketStatus', 'ticketNo', 'ticketQty'];
export const approvalFields = ['quantity', 'actualQty', 'marker', 'markerLength', 'layers', 'ratio', 'bundleSize'];
export const maxBatchPlans = 50;

// 每条来源保留选择时的版本和可裁上限，按配码去重，不能从公共输入覆盖来源。
export function batchDraft(source: CuttingSource) {
  const { mpsLineId, scheduleId, sourceVersion, cutDate, quantity } = source;
  return { mpsLineId, scheduleId, sourceVersion, cutDate, quantity, remaining: quantity };
}

// 表头筛选可能暂时隐藏勾选的配码。恢复全部来源后由经办人再次核对，不在本次点击中提交。
export function reviewBatch(table?: { hasQuery: boolean; reset: () => void }) {
  if (!table) return false;
  if (!table.hasQuery) return true;
  table.reset();
  return false;
}

type Access = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'canViewField' | 'canEditField' | 'permissionsReady'>;
export function access(user: Access) {
  const can = (op: string) => user.permissionsReady && user.hasPermission('cutting:plan:query') && user.hasPermission('cutting:plan:' + op);
  const view = (key: string) => {
    if (!can('query')) return false;
    const duty = dutyFor(key);
    if (duty) return user.hasPermission('personnel:employee:query') && user.canViewField('personnelEmployee', 'name')
      && user.canViewField(resource, duty.key);
    if (['itemCode', 'color', 'sizeName'].includes(key)) return user.hasPermission('mps:order:query') && user.canViewField('mpsOrder', key);
    if (key === 'mpsNumber') return user.canViewField(resource, 'mpsLineId') && user.canViewField('mpsOrder', 'number');
    if (key === 'scheduleNumber' || key === 'scheduleId')
      return (
        user.hasPermission('supply:schedule:query') && user.canViewField(resource, 'scheduleId') && user.canViewField('supplySchedule', 'number')
      );
    return user.canViewField(resource, key);
  };
  const write = (key: string, create: boolean) =>
    can(create ? 'add' : 'update') && view(key) && (!dutyFor(key) || view('cutDate')) &&
    user.canEditField(create ? resource + 'Create' : resource, key);
  const act = (action: CuttingAction) =>
    can(action) &&
    view('status') &&
    (action === 'void' || cardAccess.every(view)) &&
    (action !== 'approve' || approvalFields.every(view)) &&
    (action !== 'split' || user.canEditField(resource, 'ticketQty')) &&
    (action !== 'exception' || (view('reason') && user.canEditField(resource, 'reason'))) &&
    (action !== 'restore' || view('reason'));
  return { can, view, write, act };
}

export function changes(row: CuttingFields, original: CuttingFields | undefined, writable: (key: string) => boolean) {
  const patch: CuttingFields = {};
  for (const key of editable) {
    const value = row[key];
    if (!writable(key) || (value == null && original?.[key] == null)) continue;
    if (value !== original?.[key]) Object.assign(patch, { [key]: value });
  }
  return patch;
}
export function bundleSummary(row: CuttingFields) {
  if (!row.actualQty || !row.bundleSize || !row.layers || !row.ratio) return '';
  const total = row.layers * row.ratio;
  if (total !== row.actualQty) return '铺布可裁 ' + total + ' 件，与实裁件数不一致';
  const count = Math.ceil(total / row.bundleSize);
  return '共 ' + count + ' 扎，末扎 ' + (total - (count - 1) * row.bundleSize) + ' 件';
}
