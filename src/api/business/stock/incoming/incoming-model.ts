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
export const editableBoard = ['customerId', 'warehouseId', 'processId', 'customerItem', 'unit', 'contractNo', 'processRemark', 'part', 'price'];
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
export function draftPatch(draft: Partial<IncomingRow>, original: Partial<IncomingRow>, canWrite: (key: string) => boolean, direct = false) {
  const result: Record<string, unknown> = {};
  for (const field of fieldsFor(draft.kind, direct)) {
    const key = field as keyof IncomingRow;
    if (!canWrite(field)) continue;
    const value = draft[key] ?? null;
    if (original.id ? value !== (original[key] ?? null) : value !== null) result[field] = value;
  }
  return result;
}
