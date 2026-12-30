import type { Action, Workshop, Stage } from '/@/api/business/quality/workshop/workshop-model';
import type { Row } from '/@/api/business/project/project-model';
import { useUserStore } from '/@/store/modules/system/user';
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
    line.passed === true && line.id && line.materialId && line.materialIdLabel && line.quantity ? [{ ...line, position: index + 1 }] : []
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
  const can = (op: string) => user.hasPermission(permission + op);
  const view = (key: string): boolean => {
    if (key === 'inspectorName') return view('inspectorId');
    if (!user.canViewField(resource, key)) return false;
    switch (key) {
      case 'mpsNo':
      case 'mpsId':
        return mps.view('number');
      case 'itemCode':
      case 'color':
      case 'sizeName':
        return mps.view(key);
      case 'dispatchId':
      case 'dispatchNo':
        return user.canViewField('dispatchJob', 'number');
      case 'inspectorId':
        return user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName');
      case 'processName':
        return (
          user.canViewField('dispatchJob', 'processId') &&
          user.hasPermission('process:operation:query') &&
          user.canViewField('processOperation', 'name')
        );
      case 'inspectionQty':
        return (
          user.canViewField('dispatchJob', 'quantity') || (user.hasPermission('project:bid:query') && user.canViewField('bidProject', 'quantity'))
        );
      case 'projectNumber':
      case 'projectId':
        return user.hasPermission('project:bid:query') && user.canViewField('bidProject', 'number');
      case 'materialName':
      case 'projectLineId':
        return user.hasPermission('project:bid:query') && user.canViewField('bidProject', 'lines') && user.canViewField('bidProject', 'materialId');
      case 'acceptedQty':
      case 'repairedQty':
        return view('inspectionQty') && view('badQty');
      default:
        return true;
    }
  };
  const write = (key: string, create = false) => view(key) && user.canEditField(create ? resource + 'Create' : resource, key);
  return { view, can, write };
}
