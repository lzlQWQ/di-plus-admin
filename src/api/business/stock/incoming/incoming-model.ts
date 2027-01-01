import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export const kindLabels = { BOARD: '做板', RECEIPT: '收货', SHIPMENT: '发货', RETURN: '退货', SETTLEMENT: '加工结算', CREDIT: '退货抵减' } as const;
export type IncomingKind = keyof typeof kindLabels;
export const statusLabels = { DRAFT: '草稿', APPROVED: '已审核', POSTED: '已过账', REVERSED: '已冲销', CANCELLED: '已作废' } as const;
export type IncomingStatus = keyof typeof statusLabels;

export interface IncomingRow {
  id: Id;
  number?: string;
  kind?: IncomingKind;
  status?: IncomingStatus;
  boardId?: Id;
  boardNumber?: string;
  sourceId?: Id;
  sourceNumber?: string;
  customerId?: Id;
  customerName?: string;
  warehouseId?: Id;
  warehouseName?: string;
  processId?: Id;
  processName?: string;
  incomingProcessIds?: Id[];
  incomingProcessLabels?: Record<Id, string>;
  date?: string;
  customerItem?: string;
  unit?: string;
  contractNo?: string;
  processRemark?: string;
  part?: string;
  colorCode?: string;
  sizeCode?: string;
  barcode?: string;
  quantity?: string;
  price?: string;
  amount?: string;
  reserved?: string;
  used?: string;
  available?: string;
  returnReserved?: string;
  returned?: string;
  remark?: string;
  version: number;
  createTime?: string;
  updateTime?: string;
  extensions?: Record<string, string[]>;
  totalReceipt?: string;
  totalShipment?: string;
  totalReturn?: string;
  stockBalance?: string;
  settledFee?: string;
}

export interface IncomingQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  boardId?: Id;
  kind?: IncomingKind;
  pending?: boolean;
  returnable?: boolean;
  extensionFilter?: string;
}

export const labels: Record<string, string> = {
  totalReceipt: '本板实收',
  totalShipment: '本板累计发货',
  totalReturn: '本板累计退货',
  stockBalance: '本板在库',
  settledFee: '本板净结算额',
  id: '主键',
  number: '单号',
  kind: '单据类别',
  status: '状态',
  boardId: '做板单主键',
  boardNumber: '板号',
  sourceId: '来源单据',
  sourceNumber: '来源单号',
  customerId: '客户',
  customerName: '客户名称',
  warehouseId: '保管仓库',
  warehouseName: '仓库名称',
  processId: '本厂外发工序',
  processName: '本厂工序名称',
  incomingProcessIds: '来料加工工序',
  date: '业务日期',
  customerItem: '客户款号',
  unit: '单位',
  contractNo: '合同号',
  processRemark: '工艺说明',
  part: '部位',
  colorCode: '色号',
  sizeCode: '尺码',
  barcode: '收货条码',
  quantity: '单据数量',
  price: '加工单价',
  amount: '加工金额',
  reserved: '已占用',
  used: '已执行',
  available: '剩余可转',
  returnReserved: '退货占用',
  returned: '已退货',
  remark: '备注',
  version: '乐观锁版本',
  createTime: '创建时间',
  updateTime: '更新时间',
};
export const columns = [
  'number',
  'kind',
  'status',
  'boardNumber',
  'sourceNumber',
  'customerName',
  'warehouseName',
  'processName',
  'incomingProcessIds',
  'date',
  'customerItem',
  'unit',
  'contractNo',
  'processRemark',
  'part',
  'colorCode',
  'sizeCode',
  'barcode',
  'quantity',
  'price',
  'amount',
  'reserved',
  'used',
  'available',
  'returnReserved',
  'returned',
  'remark',
  'createTime',
  'updateTime',
];
export const decimals = new Set(['quantity', 'price', 'amount', 'reserved', 'used', 'available', 'returnReserved', 'returned']);
export const editableBoard = ['customerId', 'warehouseId', 'processId', 'incomingProcessIds', 'customerItem', 'unit', 'contractNo', 'processRemark', 'part', 'price'];
export const receiptFields = ['barcode', 'colorCode', 'sizeCode'];
export const fieldsFor = (kind?: IncomingKind, direct = false) => [
  ...(kind === 'BOARD' || (kind === 'RECEIPT' && direct) ? editableBoard : []),
  ...(kind === 'RECEIPT' ? receiptFields : []),
  'date',
  'quantity',
  'remark',
];
export const requiredFor = (kind?: IncomingKind, direct = false) => [
  ...(kind === 'BOARD' || (kind === 'RECEIPT' && direct) ? ['customerId', 'warehouseId', 'customerItem', 'unit', 'price'] : ['sourceId']),
  ...(kind === 'RECEIPT' && direct ? ['processId', 'processRemark'] : []),
  ...(kind === 'RECEIPT' ? ['barcode'] : []),
  'date',
  'quantity',
];
export const targets = { receive: 'RECEIPT', ship: 'SHIPMENT', return: 'RETURN', settle: 'SETTLEMENT' } as const;
export const writes = { approve: '审核', unapprove: '撤审', post: '过账', reverse: '冲销', cancel: '作废' } as const;
export type Transfer = keyof typeof targets;
export type CreateAction = Transfer | 'directReceive';
export function isDirectReceipt(row: Partial<IncomingRow>, view: (key: string) => boolean) {
  return row.kind === 'RECEIPT' && view('sourceId') && view('boardId') && !row.sourceId && !row.boardId;
}
// 退货选单与服务端原单字段门槛一致。普通待结量仍须可见，但不参与可退量计算。
const returnSourceFields = ['kind', 'status', 'number', 'quantity', 'warehouseId', 'customerId', 'available', 'returned', 'returnReserved'];
type Access = (key: string) => boolean;
export function canSelectReturns(can: Access, view: Access) {
  return can('query') && can('return') && returnSourceFields.every(view);
}

// 数据库存储 decimal(18,6)，缺失、超精度或无效值都不能被替换为零。
function units(value: unknown): Decimal | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = String(value);
  if (typeof value !== 'string' || !/^\d{1,12}(?:\.\d{1,6})?$/.test(value)) return;
  return new Decimal(value);
}

export function returnBalance(row: Partial<IncomingRow> | undefined, can: Access, view: Access) {
  if (!canSelectReturns(can, view) || row?.kind !== 'SHIPMENT' || row.status !== 'POSTED') return;
  const total = units(row.quantity);
  const used = units(row.returned);
  const held = units(row.returnReserved);
  if (!total || !used || !held) return;
  const left = total.minus(used).minus(held);
  if (left.gt(0)) return left.toFixed();
}

export function canOpenReturn(row: IncomingRow | undefined, current: IncomingRow | undefined, can: Access, view: Access) {
  return !!row && !!current && current.id === row.id && row.version != null && row.version === current.version &&
    !!returnBalance(row, can, view) && !!returnBalance(current, can, view);
}

export function fitsReturn(quantity: unknown, balance?: string) {
  const requested = units(quantity);
  const left = units(balance);
  return !!left && !!requested && requested.gt(0) && requested.lte(left);
}

export type Transition = keyof typeof writes;
export const transfers: Record<IncomingKind, Transfer[]> = {
  BOARD: ['receive'],
  RECEIPT: ['ship'],
  SHIPMENT: ['return', 'settle'],
  RETURN: ['settle'],
  SETTLEMENT: [],
  CREDIT: [],
};
export const transitions: Record<IncomingStatus, Transition[]> = {
  DRAFT: ['approve', 'cancel'],
  APPROVED: ['post', 'unapprove'],
  POSTED: ['reverse'],
  CANCELLED: [],
  REVERSED: [],
};
export function targetKind(op: Transfer, source?: IncomingKind): IncomingKind {
  return op === 'settle' && source === 'RETURN' ? 'CREDIT' : targets[op];
}
type ProcessRights = {
  permissionsReady: boolean;
  hasPermission: (permission: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
};

// 主单和专用工序同时授权才可选用、回读或展开原档扩展字段。
export function canReadProcesses(user: ProcessRights) {
  return user.permissionsReady && user.hasPermission('stock:incoming:query') && user.hasPermission('process:incoming:query') &&
    user.canViewField('stockIncoming', 'incomingProcessIds') &&
    ['code', 'name', 'enabled'].every((key) => user.canViewField('processIncoming', key));
}

export function validProcessIds(ids?: Id[]) {
  if (ids == null) return true;
  return Array.isArray(ids) && ids.length <= 50 && new Set(ids).size === ids.length &&
    ids.every((key) => typeof key === 'string' && /^[1-9]\d{0,18}$/.test(key) && (key.length < 19 || key <= '9223372036854775807'));
}

// 使用同张单的历史文字，禁止按现名或序号猜测，同组回显不完整时不显示任何原键。
export function processText(row: Partial<IncomingRow>) {
  const ids = row.incomingProcessIds;
  if (!ids?.length || !validProcessIds(ids)) return '';
  const names = ids.map((id) => row.incomingProcessLabels?.[id]?.trim());
  return names.every((name, index) => !!name && name !== ids[index]) ? names.join('、') : '';
}

// 可见且从未选择过的历史单返回空数组。字段缺失时，保留原关联并禁止编辑。
export function canEditProcesses(original: Partial<IncomingRow>) {
  if (!original.id) return true;
  return Array.isArray(original.incomingProcessIds) && (!original.incomingProcessIds.length || !!processText(original));
}

// 公司启用后只约束新增或原先已有值的根单，沿来源继承的单据不能改选。
export function appliesRequired(key: string, original: Partial<IncomingRow>) {
  return !original.id || (key === 'incomingProcessIds' ? !!original.incomingProcessIds?.length : !!original[key as keyof IncomingRow]);
}

export function draftPatch(draft: Partial<IncomingRow>, original: Partial<IncomingRow>, canWrite: (key: string) => boolean, direct = false) {
  const result: Record<string, unknown> = {};
  for (const field of fieldsFor(draft.kind, direct)) {
    const key = field as keyof IncomingRow;
    if (!canWrite(field)) continue;
    if (key === 'incomingProcessIds') {
      if (!canEditProcesses(original)) continue;
      const before = original.incomingProcessIds ?? [];
      const after = draft.incomingProcessIds ?? [];
      if (before.length !== after.length || after.some((id, index) => before[index] !== id)) result[field] = [...after];
      continue;
    }
    const value = draft[key] ?? null;
    if (original.id ? value !== (original[key] ?? null) : value !== null) result[field] = value;
  }
  return result;
}
