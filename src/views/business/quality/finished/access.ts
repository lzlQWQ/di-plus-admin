import Decimal from 'decimal.js';
import { displayDecimal } from '/@/lib/decimal';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';
import { useMpsAccess } from '/@/views/business/mps/order/access';
import {
  finishedAccess,
  headerInputs,
  lineInputs,
  permission,
  resource,
  type Action,
  type Inspection,
  type InspectionLine,
  type Query,
} from '/@/api/business/quality/finished/finished-model';

export const meta = { resource, permission, title: '成品检验单', tableId: TABLE_ID_CONST.BUSINESS.FINISHED_INSPECTION } as const;
export const stages: Record<string, string> = { EARLY: '初期', MIDDLE: '中期', FINAL: '尾期' };
export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', VOID: '已作废' };
export const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'success', VOID: 'default' };
export const actions: Record<Action, string> = { approve: '审核', unapprove: '反审核', void: '作废' };
export const fromStatus: Record<Action, string> = { approve: 'DRAFT', unapprove: 'APPROVED', void: 'DRAFT' };
export const operations = Object.keys(actions) as Action[];
export const titles: Record<string, string> = {
  number: '检验单号',
  status: '状态',
  date: '送检日期',
  criterionId: '检验项目',
  resultStatus: '项目判定',
  resultImages: '项目实拍图片',
  approvedName: '审核人',
  approvedAt: '审核时间',
  sampleId: '样品订单',
  sampleLineId: '样品配码',
  sampleNo: '样品单号',
  inspectionStage: '检验阶段',
  minorQty: '轻微缺陷数',
  majorQty: '严重缺陷数',
  minorDefects: '项目轻微缺陷数',
  majorDefects: '项目严重缺陷数',
  washStandard: '洗后标准',
  washActual: '洗后实测值',
  negativeTolerance: '负公差',
  mpsId: '生产制单',
  mpsLineId: '制单配码',
  mpsNo: '制单号',
  productionNo: '生产订单号',
  itemCode: '款号',
  itemName: '款名',
  po: 'PO',
  color: '颜色',
  sizeName: '尺码',
  lineQuantity: '配码件数',
  availableQty: '可送检件数',
  batchQty: '送检件数',
  inspectionQty: '实检件数',
  badQty: '不良件数',
  goodQty: '合格件数',
  passed: '检验结果',
  parentNo: '原检验单号',
  planName: '品质方案',
  requirement: '检验要求',
  defect: '缺陷描述',
  defectImages: '缺陷图片',
  prenatalImages: '产前图片',
  hasPrenatal: '有产前图',
  craftPosition: '检验工艺部位',
  craftImages: '工艺图片',
  bomInspected: '本轮用料已检',
  priorBomInspected: '上次已审用料状态',
  remark: '备注',
  lines: '检验明细',
  kind: '类型',
  label: '检验项目',
  standard: '标准',
  tolerance: '公差',
  actual: '实测值',
  qualified: '判定',
  note: '项目说明',
  createTime: '创建时间',
  updateTime: '更新时间',
};
export const groups = { RESULT: '检验结果', SIZE: '尺寸检验', MATERIAL: '用料检验', CRAFT: '工艺检验' } as const;
export const numeric = new Set([
  'minorQty',
  'majorQty',
  'minorDefects',
  'majorDefects',
  'washStandard',
  'washActual',
  'negativeTolerance',
  'lineQuantity',
  'availableQty',
  'batchQty',
  'inspectionQty',
  'badQty',
  'goodQty',
  'actual',
  'tolerance',
]);
export const auditKeys = ['createTime', 'updateTime'] as const;
export const auditTime = (raw?: string) => raw?.replace('T', ' ').slice(0, 19) || '—';
export const summaryKeys = [
  'mpsNo',
  'sampleNo',
  'productionNo',
  'itemCode',
  'itemName',
  'po',
  'color',
  'sizeName',
  'lineQuantity',
  'parentNo',
  'planName',
  'requirement',
  'approvedName',
  'approvedAt',
] as const;
export const header = new Set([
  'inspectionStage',
  'minorQty',
  'majorQty',
  'number',
  'status',
  'date',
  'batchQty',
  'inspectionQty',
  'badQty',
  'goodQty',
  'passed',
  ...auditKeys,
]);

export function useFinishedAccess() {
  const user = useUserStore();
  const rights = finishedAccess(user);
  const mps = useMpsAccess();
  const dependencies: Record<string, string> = {
    mpsNo: 'number',
    productionNo: 'productionId',
    lineQuantity: 'quantity',
    availableQty: 'quantity',
    itemCode: 'itemCode',
    itemName: 'itemName',
    po: 'po',
    color: 'color',
    sizeName: 'sizeName',
  };
  const productionVisible = () => rights.sourceVisible() && mps.view('number') && mps.view('productionLineId');
  const view = (key: string) => {
    if (!rights.view(key)) return false;
    if (key === 'approvedAt') return rights.view('status');
    if (key === 'sampleNo') return rights.sampleVisible();
    if (key === 'washStandard' || key === 'negativeTolerance')
      return (
        user.hasPermission('product:item:query') &&
        user.hasPermission('product:item:techQuery') &&
        ['name', 'styleSize', 'measureUnit', 'measureValue', 'positiveError', 'negativeError', 'washValue', 'approvedFlag'].every((field) =>
          user.canViewField('productItemTechGrade', field)
        ) &&
        user.canViewField('productItem', 'sizes')
      );
    if (dependencies[key] && rights.sampleVisible()) {
      if (['lineQuantity', 'availableQty', 'itemCode', 'itemName'].includes(key)) return true;
      if (
        (key === 'sizeName' || key === 'color') &&
        user.canViewField('sampleOrder', key === 'color' ? 'color' : 'size') &&
        user.canViewField('productItem', key === 'color' ? 'colors' : 'sizes')
      )
        return true;
    }
    return !dependencies[key] || (productionVisible() && mps.view(dependencies[key]));
  };
  const sourceVisible = () => productionVisible() || rights.sampleVisible();
  const sampleTransfer = () => rights.can('add') && rights.samplePreview();
  const transfer = () => rights.can('add') && mps.canPickExecution() && rights.mayPreview();
  const authorized = (op: Action) =>
    rights.can(op) && sourceVisible() && view('status') && (op !== 'approve' || ['passed', 'batchQty', 'inspectionQty', 'lineQuantity'].every(view));
  const allowed = (row: Inspection | undefined, op: Action) =>
    !!row?.id && row.version != null && row.status === fromStatus[op] && !(op === 'approve' && row.pendingResult) && authorized(op);
  return { ...rights, view, sourceVisible, productionVisible, sampleTransfer, transfer, authorized, allowed };
}

export function headerConditions(query: Query, view: (key: string) => boolean) {
  const allowed = (key: string) => header.has(key) && view(key);
  return {
    headerFilters: query.headerFilters?.filter((f) => allowed(f.field)).map((f) => ({ ...f })),
    headerSort: query.headerSort && allowed(query.headerSort.field) ? { ...query.headerSort } : undefined,
  };
}

export function quantityIssue(draft: Partial<Inspection>, limit?: string | number | null) {
  for (const key of ['minorQty', 'majorQty'] as const) {
    if (draft[key] != null && !/^\d{1,9}$/.test(displayDecimal(draft[key]))) return titles[key] + '必须为9位以内非负整数';
  }
  const batch = displayDecimal(draft.batchQty);
  if (draft.batchQty != null) {
    if (!/^[1-9]\d{0,8}$/.test(batch)) return '送检件数必须为9位以内正整数';
    if (limit != null && new Decimal(batch).gt(limit)) return '送检件数不能超过 ' + displayDecimal(limit);
  }
  const quantity = displayDecimal(draft.inspectionQty),
    bad = displayDecimal(draft.badQty);
  if (draft.inspectionQty != null) {
    if (!/^[1-9]\d{0,8}$/.test(quantity)) return '实检件数必须为9位以内正整数';
    if (draft.batchQty != null && new Decimal(quantity).gt(batch)) return '实检件数不能超过送检件数';
    if (limit != null && new Decimal(quantity).gt(limit)) return '实检件数不能超过 ' + displayDecimal(limit);
  }
  if (draft.badQty != null) {
    if (!/^\d{1,9}$/.test(bad)) return '不良件数必须为9位以内非负整数';
    if (draft.inspectionQty != null && new Decimal(bad).gt(quantity)) return '不良件数不能超过实检件数';
  }
}

export function changes(draft: Partial<Inspection>, old: Inspection | undefined, write: (key: string) => boolean) {
  const patch: Record<string, unknown> = {};
  for (const key of headerInputs.filter(write)) {
    const clean = (value?: string | number | null) =>
      value == null || value === '' ? '' : numeric.has(key) || typeof value === 'number' ? displayDecimal(value) : value.trim();
    const value = clean(draft[key]);
    if (value !== clean(old?.[key])) patch[key] = value;
  }
  return patch;
}
export function lineChanges(row: InspectionLine, previous: InspectionLine | undefined, write: (key: string) => boolean) {
  const result: Record<string, unknown> = { sourceKey: row.sourceKey };
  if (row.kind === 'RESULT' && row.newResult && write('criterionId')) {
    result.criterionId = row.criterionId;
    result.criterionVersion = row.criterionVersion;
  }
  for (const key of lineInputs.filter(write)) {
    if ((key === 'resultStatus' || key === 'resultImages') && row.kind !== 'RESULT') continue;
    if (key === 'qualified' && row.kind === 'RESULT') continue;
    if ((key === 'craftPosition' || key === 'craftImages') && row.kind !== 'CRAFT') continue;
    if (key === 'bomInspected' && row.kind !== 'MATERIAL') continue;
    if ((key === 'qualified' && row.kind === 'SIZE') || ((key === 'actual' || key === 'washActual') && row.kind !== 'SIZE')) continue;
    const clean = (value?: string | number | boolean | null) =>
      typeof value === 'boolean'
        ? value
        : typeof value === 'number'
        ? displayDecimal(value)
        : value == null || value === ''
        ? ''
        : numeric.has(key)
        ? displayDecimal(value)
        : value.trim();
    const value = clean(row[key]);
    if (value !== clean(previous?.[key])) result[key] = value;
  }
  return result;
}
