import type { Action, Workshop, Stage } from '/@/api/business/quality/workshop/workshop-model';
import type { Row } from '/@/api/business/project/project-model';
import { useUserStore } from '/@/store/modules/system/user';
import { useDispatchAccess } from '/@/constants/business/dispatch/dispatch-const';
import { canQueryItem, itemStageAccess } from '/@/api/business/product/item/item-stage';
import { useMpsAccess } from '/@/views/business/mps/order/access';

export const resource = 'qualityWorkshop';
export const permission = 'quality:workshop:';
export const titles: Record<string, string> = {
  number: '质检单号',
  status: '状态',
  dispatchId: '派工单',
  dispatchNo: '派工单号',
  mpsId: '制单',
  mpsNo: '制单号',
  itemCode: '款号',
  color: '颜色',
  sizeName: '尺码',
  processName: '工序',
  inspectorId: '委派人员',
  inspectionQty: '实检件数',
  badQty: '不良件数',
  acceptedQty: '合格件数',
  defect: '缺陷说明',
  remark: '任务备注',
  createTime: '创建时间',
  updateTime: '修改时间',
  repairedQty: '返修完成数',
  inspectorName: '检验人员',
  taskImages: '任务图片',
  confirmImages: '确认图片',
  resultImages: '结果图片',
  projectId: '中标项目',
  projectLineId: '项目用料行',
  projectNumber: '项目单号',
  materialName: '报价用料',
};
export const states: Record<Stage, string> = { DRAFT: '草稿', ASSIGNED: '已委派', CONFIRMED: '已确认', RESULT: '已出结果', VOID: '已作废' };
export const actions: Record<Action, string> = { assign: '委派', confirm: '确认检验', result: '生成结果', reverse: '撤回上一步', void: '作废' };
export const operations = Object.keys(actions) as Action[];
export const headers = new Set([
  'number',
  'status',
  'mpsNo',
  'dispatchNo',
  'processName',
  'itemCode',
  'color',
  'sizeName',
  'inspectionQty',
  'badQty',
  'acceptedQty',
  'createTime',
  'updateTime',
]);
export const quantities = new Set(['inspectionQty', 'acceptedQty', 'badQty', 'repairedQty']);
/** 保留原标段行号，未中标或不可见的行不进入候选。 */
export function inspectionMaterials(lines: Row[] = []) {
  return lines.flatMap((line, index) =>
    line.passed === true && line.id && line.materialId && line.materialIdLabel?.trim() &&
    line.quantity != null && Number.isSafeInteger(line.quantity) && line.quantity > 0 ? [{ ...line, position: index + 1 }] : []
  );
}
export function summaryKeys(row: Partial<Workshop>, confirming: boolean) {
  const project = row.projectId || row.projectLineId || row.projectNumber || row.materialName;
  const source = project ? ['projectNumber', 'materialName'] : ['dispatchNo', 'mpsNo', 'itemCode', 'color', 'sizeName', 'processName'];
  return [
    ...source.filter((key) => row[key as keyof Workshop] != null),
    'inspectionQty',
    ...(confirming ? [] : ['badQty', 'defect', 'acceptedQty']),
    ...(!confirming && !project ? ['repairedQty'] : []),
    'createTime',
    'updateTime',
  ];
}
export function allowed(row: Partial<Workshop> | undefined, action: Action) {
  if (!row?.status) return false;
  switch (action) {
    case 'assign':
    case 'void':
      return row.status === 'DRAFT';
    case 'confirm':
      return row.status === 'ASSIGNED';
    case 'result':
      return row.status === 'CONFIRMED';
    case 'reverse':
      return (
        row.status === 'ASSIGNED' ||
        row.status === 'CONFIRMED' ||
        (row.status === 'RESULT' && row.repairedQty != null && /^0(?:\.0+)?$/.test(row.repairedQty))
      );
  }
}
export function useWorkshop() {
  const user = useUserStore();
  const mps = useMpsAccess();
  const dispatch = useDispatchAccess();
  // 中标用料和工票质检为独立入口，共同字段只要求其实际来源获权。
  const fromDispatch = () => dispatch.can('query') && dispatch.sources() && canQueryItem(user) &&
    ['number', 'status', 'productionId', 'productionLineId', 'quantity'].every(mps.view) &&
    ['number', 'quantity', 'employeeId', 'processId', 'ticketId', 'status'].every(dispatch.view);
  const canMaterial = (kind: 'item' | 'accessory') => user.hasPermission('material:' + kind + ':query') &&
    ['code', 'name'].every((key) => user.canViewField(kind === 'item' ? 'materialItem' : 'materialAccessory', key));
  const fromProject = () => user.hasPermission('project:bid:query') &&
    ['number', 'status', 'lines', 'passed', 'materialId', 'quantity'].every((key) => user.canViewField('bidProject', key)) &&
    (canMaterial('item') || canMaterial('accessory'));
  const can = (op: string) => user.hasPermission(permission + op);
  const view = (key: string): boolean => {
    if (key === 'inspectorName') return view('inspectorId');
    if (!user.canViewField(resource, key)) return false;
    switch (key) {
      case 'mpsNo':
      case 'mpsId':
        return fromDispatch() && mps.view('number');
      case 'itemCode':
      case 'color':
      case 'sizeName':
        return fromDispatch() && mps.view(key);
      case 'dispatchId':
      case 'dispatchNo':
        return fromDispatch();
      case 'inspectorId':
        return user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName');
      case 'processName':
        return fromDispatch();
      case 'inspectionQty':
        return fromDispatch() || fromProject();
      case 'projectNumber':
      case 'projectId':
      case 'materialName':
      case 'projectLineId':
        return fromProject();
      case 'acceptedQty':
      case 'repairedQty':
        return view('inspectionQty') && view('badQty');
      default:
        return true;
    }
  };
  const write = (key: string, create = false) => view(key) && user.canEditField(create ? resource + 'Create' : resource, key);
  const canAdd = (project: boolean) => can('query') && can('add') && write('inspectorId', true) &&
    (project ? write('projectId', true) && write('projectLineId', true) : write('dispatchId', true));
  // 仅派工来源的不良件联动返工。反向动作需要独立的冲销权及相同的件数修改权。
  const canAct = (row: Partial<Workshop> | undefined, action: Action) => {
    if (!row || !can('query') || !can(action) || !view('status') || !allowed(row, action)) return false;
    if (action !== 'result' && !(action === 'reverse' && row.status === 'RESULT')) return true;
    if (!view('badQty') || !view('acceptedQty') || !row.badQty || !/^\d+(?:\.0+)?$/.test(row.badQty)) return false;
    if (/^0(?:\.0+)?$/.test(row.badQty)) return true;
    if (row.projectId || row.projectLineId) return !row.dispatchId && fromProject();
    return !!row.dispatchId && view('dispatchId') && dispatch.can(action === 'result' ? 'rework' : 'reverse') && dispatch.write('reworkQuantity');
  };
  const accessKey = () => {
    const stage = itemStageAccess(user);
    return [can('query'), can('summary'), can('history'), fromDispatch(), fromProject(), stage.formal, stage.design,
      canMaterial('item'), canMaterial('accessory'), user.canViewField('bidProject', 'name'), user.canViewField('bidProject', 'itemName'),
      ...Object.keys(titles).map(view)].join(',');
  };
  return { view, can, write, canAdd, canAct, canMaterial, accessKey };
}
