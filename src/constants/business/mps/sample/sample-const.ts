import type { Kind, Status, Purpose, Inspection, Operation } from '/@/api/business/mps/sample/sample-model';

export const MPS_SAMPLE_KIND_ENUM = {
  LOAN: { value: 'LOAN', desc: '借用' },
  RETURN: { value: 'RETURN', desc: '归还' },
} as const;
export const MPS_SAMPLE_STATUS_ENUM = {
  DRAFT: { value: 'DRAFT', desc: '草稿' },
  APPROVED: { value: 'APPROVED', desc: '已审核' },
} as const;
export const MPS_SAMPLE_PURPOSE_ENUM = {
  PHOTO: { value: 'PHOTO', desc: '拍照' },
  INSPECTION: { value: 'INSPECTION', desc: '送检' },
} as const;
export const MPS_SAMPLE_INSPECTION_ENUM = {
  INTERNAL: { value: 'INTERNAL', desc: '内检' },
  EXTERNAL: { value: 'EXTERNAL', desc: '外检' },
  HQ: { value: 'HQ', desc: '总部检测' },
} as const;
export default { MPS_SAMPLE_KIND_ENUM, MPS_SAMPLE_STATUS_ENUM, MPS_SAMPLE_PURPOSE_ENUM, MPS_SAMPLE_INSPECTION_ENUM };

export const actions: Record<Operation, string> = {
  return: '归还样衣', approve: '审核', revoke: '反审核', delete: '删除',
};
export const titles: Record<string, string> = {
  number: '样衣单号', kind: '单据类型', status: '状态', date: '业务日期', sourceId: '原借出单', employeeId: '经办人',
  purpose: '用途', inspection: '送检类型', warehouseId: '仓库', lotId: '成品批次', binId: '库位', mpsLineId: '制单号',
  styleId: '款号', skuId: '货品规格', color: '颜色', size: '尺码', po: 'PO', quantity: '数量', returnedQuantity: '已还数量',
  remainingQuantity: '待还数量', stockId: '出入库单', remark: '备注', createTime: '创建时间', updateTime: '更新时间',
  available: '可用数量', returns: '本次归还数量', autoApprove: '归还后立即审核',
};
export const lotFields = ['lotId', 'mpsLineId', 'styleId', 'skuId', 'color', 'size', 'binId', 'po'] as const;
export const headers = [
  'number', 'kind', 'status', 'date', 'purpose', 'inspection', 'mpsLineId', 'styleId', 'color', 'size',
  'quantity', 'returnedQuantity', 'remainingQuantity', 'employeeId', 'warehouseId', 'lotId', 'skuId', 'binId',
  'po', 'sourceId', 'stockId', 'remark', 'createTime', 'updateTime',
] as const;
export const sortable = new Set([
  'number', 'date', 'kind', 'status', 'purpose', 'inspection', 'quantity', 'returnedQuantity',
  'remainingQuantity', 'remark', 'createTime', 'updateTime',
]);
export const labelKey = (key: string) => key.endsWith('Id') ? key.slice(0, -2) + 'Name' : key;
export function displayValue(field: string, value: unknown) {
  if (typeof value !== 'string' || !value) return '—';
  if (field === 'status') return MPS_SAMPLE_STATUS_ENUM[value as Status]?.desc || '—';
  if (field === 'kind') return MPS_SAMPLE_KIND_ENUM[value as Kind]?.desc || '—';
  if (field === 'purpose') return MPS_SAMPLE_PURPOSE_ENUM[value as Purpose]?.desc || '—';
  if (field === 'inspection') return MPS_SAMPLE_INSPECTION_ENUM[value as Inspection]?.desc || '—';
  return value;
}
