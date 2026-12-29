import type { useUserStore } from '/@/store/modules/system/user';
import type { Kind, PieceVO, Status } from '/@/api/business/pieces/stock/stock-model';
import { canReference } from '/@/components/business/partner/reference';

export const resource = 'pieceStock';
export const kinds: Record<Kind, string> = {
  semiIn: '半成品入库',
  semiOut: '半成品出库',
  semiTransfer: '半成品调拨',
  semiCount: '半成品盘点',
  semiAdjust: '半成品调整',
  cutIn: '裁片入库',
  cutOut: '裁片出库',
  cutReturn: '裁片红单退仓',
  cutTransfer: '裁片调拨',
  cutIssue: '委外领裁片',
};
export const states: Record<Status, string> = { DRAFT: '草稿', APPROVED: '已审核', POSTED: '已过账', REVERSED: '已冲销', VOID: '已作废' };
export const labels = {
  number: '专账单号',
  kind: '业务类型',
  status: '状态',
  ticketId: '工票',
  boxCode: '收货箱码',
  warehouseId: '仓库',
  targetWarehouseId: '调入仓',
  sourceId: '原入库单',
  factoryId: '委外加工厂',
  quantity: '业务件数',
  bookQty: '账面件数',
  deltaQty: '收发变动',
  remark: '备注',
  balance: '实存',
  reserved: '出库预占',
  available: '可用',
  itemCode: '款号',
  color: '颜色',
  sizeName: '尺码',
  perSet: '每套用量',
  kitQty: '可齐套数',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
} as const;
export const transitions = { approve: '审核', unapprove: '撤审', post: '过账', reverse: '冲销', void: '作废' } as const;
export type Action = keyof typeof transitions;
export type Column = keyof typeof labels;
export const listKeys: Column[] = [
  'number',
  'kind',
  'status',
  'ticketId',
  'boxCode',
  'warehouseId',
  'targetWarehouseId',
  'sourceId',
  'factoryId',
  'quantity',
  'bookQty',
  'deltaQty',
  'remark',
  'createBy',
  'createTime',
  'updateBy',
  'updateTime',
];
export const flowKeys: Column[] = ['warehouseId', 'balance', 'reserved', 'available', 'number', 'kind', 'status', 'deltaQty', 'createTime'];
export const kitKeys: Column[] = ['itemCode', 'color', 'sizeName', 'perSet', 'balance', 'reserved', 'available', 'kitQty'];
export const kindOptions = Object.entries(kinds).map(([value, desc]) => ({ value, desc }));
export const statusOptions = Object.entries(states).map(([value, desc]) => ({ value, desc }));
export function display(row: Partial<PieceVO>, key: Column) {
  if (key === 'kind') return row.kind ? kinds[row.kind] : '—';
  if (key === 'status') return row.status ? states[row.status] : '—';
  if (key === 'ticketId') return row.ticketNo || '—';
  if (key === 'warehouseId') return row.warehouseName || '—';
  if (key === 'targetWarehouseId') return row.targetWarehouseName || '—';
  if (key === 'sourceId') return row.sourceNo || '—';
  if (key === 'factoryId') return row.factoryName || '—';
  if (key === 'createBy') return row.createByName || '—';
  if (key === 'updateBy') return row.updateByName || '—';
  if (key === 'createTime' || key === 'updateTime') return row[key]?.replace('T', ' ') || '—';
  return String(row[key] ?? '—');
}
export function permittedAction(action: Action, status?: Status) {
  if (action === 'approve') return status === 'DRAFT';
  if (action === 'void') return status === 'DRAFT' || status === 'APPROVED';
  if (action === 'reverse') return status === 'POSTED';
  return status === 'APPROVED';
}
export const batchLimit = 50;
export function actionIssue(action: Action, rows: readonly PieceVO[]) {
  if (!rows.length) return '请先选中单据';
  if (rows.length > batchLimit) return '一次最多办理 ' + batchLimit + ' 张单据';
  if (rows.some((row) => !permittedAction(action, row.status))) return '选中的单据状态不允许' + transitions[action];
  if (rows.length > 1 && (rows.some((row) => !row.ticketId) || new Set(rows.map((row) => row.ticketId)).size !== rows.length))
    return '批办须选不同的工票，同票单据请按业务顺序分别办理';
  return '';
}
export function required(kind: Kind): Column[] {
  const keys: Column[] = ['ticketId', 'warehouseId', 'quantity'];
  if (kind === 'cutTransfer' || kind === 'semiTransfer') keys.push('targetWarehouseId');
  if (kind === 'cutIssue') keys.push('factoryId');
  if (kind === 'cutReturn') keys.push('sourceId');
  if (kind === 'semiAdjust') keys.push('remark');
  return keys;
}
type Access = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'canEditField' | 'canViewField' | 'permissionsReady'>;
export function pieceAccess(user: Access) {
  const can = (action: string) =>
    user.permissionsReady &&
    user.hasPermission('pieces:stock:query') &&
    user.hasPermission('pieces:stock:' + action) &&
    user.hasPermission('basic:warehouse:query') &&
    user.hasPermission('cutting:plan:query') &&
    ['name', 'code', 'type'].every((k) => user.canViewField('basicWarehouse', k));
  const view = (key: string) =>
    can('query') &&
    user.canViewField(resource, key) &&
    (key !== 'factoryId' || canReference('factory')) &&
    (key !== 'sourceId' || user.canViewField(resource, 'number')) &&
    (key !== 'ticketId' || user.canViewField('cuttingPlan', 'ticketNo'));
  const write = (key: string, adding: boolean) =>
    view(key) && (adding || can('update')) && user.canEditField(adding ? 'pieceStockCreate' : resource, key);
  return { can, view, write };
}
