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
export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', VOID: '已作废' };
export const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'success', VOID: 'default' };
export const actions: Record<Action, string> = { approve: '审核', unapprove: '反审核', void: '作废' };
export const fromStatus: Record<Action, string> = { approve: 'DRAFT', unapprove: 'APPROVED', void: 'DRAFT' };
export const operations = Object.keys(actions) as Action[];
export const titles: Record<string, string> = {
  number: '检验单号',
  status: '状态',
  date: '送检日期',
  mpsId: '生产制单',
  mpsLineId: '制单配码',
  mpsNo: '制单号',
  productionNo: '生产订单号',
  itemCode: '款号',
  itemName: '款名',
  po: 'PO',
  color: '颜色',
  sizeName: '尺码',
  lineQuantity: '下达数量',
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
export const groups = { SIZE: '尺寸检验', MATERIAL: '用料检验', CRAFT: '工艺检验' } as const;
export const numeric = new Set(['lineQuantity', 'availableQty', 'batchQty', 'inspectionQty', 'badQty', 'goodQty', 'actual', 'tolerance']);
export const auditKeys = ['createTime', 'updateTime'] as const;
export const auditTime = (raw?: string) => raw?.replace('T', ' ').slice(0, 19) || '—';
export const summaryKeys = [
  'mpsNo',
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
] as const;
export const header = new Set(['number', 'status', 'date', 'batchQty', 'inspectionQty', 'badQty', 'goodQty', 'passed', ...auditKeys]);

export function useFinishedAccess() {
  const rights = finishedAccess(useUserStore());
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
  const view = (key: string) => rights.view(key) && (!dependencies[key] || mps.view(dependencies[key]));
  const sourceVisible = () => rights.sourceVisible() && mps.view('number') && mps.view('productionLineId');
  const transfer = () => rights.can('add') && mps.canPickExecution() && rights.mayPreview();
  const authorized = (op: Action) =>
    rights.can(op) && sourceVisible() && view('status') && (op !== 'approve' || ['passed', 'batchQty', 'inspectionQty', 'lineQuantity'].every(view));
  const allowed = (row: Inspection | undefined, op: Action) => !!row?.id && row.version != null && row.status === fromStatus[op] && authorized(op);
  return { ...rights, view, sourceVisible, transfer, authorized, allowed };
}

export function headerConditions(query: Query, view: (key: string) => boolean) {
  const allowed = (key: string) => header.has(key) && view(key);
  return {
    headerFilters: query.headerFilters?.filter((f) => allowed(f.field)).map((f) => ({ ...f })),
    headerSort: query.headerSort && allowed(query.headerSort.field) ? { ...query.headerSort } : undefined,
  };
}

export function quantityIssue(draft: Partial<Inspection>, limit?: string | number | null) {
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
  for (const key of lineInputs.filter(write)) {
    if ((key === 'qualified' && row.kind === 'SIZE') || (key === 'actual' && row.kind !== 'SIZE')) continue;
    const clean = (value?: string | boolean | null) =>
      typeof value === 'boolean' ? value : value == null || value === '' ? '' : numeric.has(key) ? displayDecimal(value) : value.trim();
    const value = clean(row[key]);
    if (value !== clean(previous?.[key])) result[key] = value;
  }
  return result;
}
