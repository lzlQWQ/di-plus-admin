import type { Id } from '/@/types/id';
import type { NoteQuery, NoteRow } from '/@/components/business/report-note/notes';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export const remarks = {
  remark1: '未交原因',
  remark2: '跟进措施',
  remark3: '承诺交期说明',
  remark4: '检验备注',
  remark5: '其他备注',
};
export const remarkKeys = Object.keys(remarks) as (keyof typeof remarks)[];
export type Notes = Partial<Record<keyof typeof remarks, string>>;
export const quantities = {
  plannedQty: '计划量',
  quantity: '已订',
  deliveredQty: '已送',
  receivedQty: '已收',
  inspectedQty: '已检',
  qualifiedQty: '合格',
  rejectedQty: '不合格',
  rejectedReturnQty: '不良退货',
  stockInQty: '入库',
  returnedQty: '采购退货',
  netQty: '净入库',
  pendingQty: '欠交',
  transitQty: '未收',
  reservedQty: '在途抵扣',
};
export const identities = {
  orderNo: '采购单号',
  accessoryFlag: '类别',
  supplierName: '供应商',
  itemCode: '物料编码',
  itemName: '物料名称',
  spec: '规格',
  color: '颜色',
  unitName: '单位',
  dueDate: '交期',
  delayDays: '交期差（天）',
  lastReceiptDate: '末次收货日',
  orderDate: '开单日期',
  status: '采购状态',
  po: 'PO',
  productionNo: '生产单号',
  requisitionNo: '申购单号',
  shares: '来源分摊',
};
export const reviewFields = { reviewed: '复核状态', reviewerName: '复核人', reviewTime: '复核时间' };
export const replyFields = {
  lineClosedAt: '行结案时间',
  lineClosedBy: '行结案人',
  lineCloseReason: '行结案说明',
  replyOverDays: '超时天数',
  replyPoints: '超时扣分',
  replyReason: '超时原因',
  replyRegisteredAt: '超时登记时间',
  replyRemindedAt: '站内催复时间',
};
export const historyFields = { action: '操作', operatorName: '操作人', operationTime: '操作时间', ...reviewFields, ...replyFields, ...remarks };
export const traceFields = {
  kind: '来源类型',
  number: '来源单号',
  status: '状态',
  bizDate: '业务日期',
  batch: '批次',
  quantity: '数量',
  rejected: '不合格',
};
export const titles = { ...identities, ...quantities, ...reviewFields, ...replyFields, ...remarks };
export type Trace = { id: Id } & Partial<Record<keyof typeof traceFields, string>>;
export type ProgressRow = NoteRow & {
  id: Id;
  orderId?: Id;
  supplierId?: Id;
  materialId?: Id;
  productionId?: Id;
  requisitionId?: Id;
  version?: number;
  revision?: number;
  accessoryFlag?: boolean;
  reviewed?: boolean;
  canOperate?: boolean;
  delayDays?: number;
  replyOverDays?: number;
  traces?: Trace[];
  extensions?: Values;
} & Partial<Record<Exclude<keyof typeof titles | keyof typeof historyFields, 'reviewed' | 'accessoryFlag' | 'delayDays' | 'replyOverDays'>, string>>;
export interface ProgressQuery extends HeaderQuery, NoteQuery {
  sourceSort?: string;
  sourceAsc?: boolean;
  pageNum: number;
  pageSize: number;
  orderId?: Id;
  accessoryFlag?: boolean;
  reviewed?: boolean;
  reminded?: boolean;
  overdue?: boolean;
  pending?: boolean;
  keyword?: string;
  dateStart?: string;
  dateEnd?: string;
  extensionFilter?: string;
}
export type Reply = { lineCloseReason?: string; replyOverDays?: number; replyPoints?: string; replyReason?: string };
export type UpdateRow = { id: Id; version: number; revision: number } & Notes & Reply;
export const operations = {
  review: '复核',
  unreview: '取消复核',
  remark: '保存备注',
  reply: '登记回复超时',
  cancelReply: '撤销超时登记',
  remind: '站内催复',
  closeLine: '采购行结案',
  reopenLine: '采购行反结案',
};
export type Operation = keyof typeof operations;
export interface Access {
  permissionsReady: boolean;
  hasPermission: (code: string) => boolean;
  canViewField: (resource: string, field: string) => boolean;
  canEditField: (resource: string, field: string) => boolean;
}

export function sourceAllowed(user: Access, accessory: boolean) {
  const order = accessory ? 'accessoryPurchase' : 'fabricPurchase';
  return (
    user.permissionsReady &&
    user.hasPermission('order:' + order.toLowerCase() + ':query') &&
    ['orderNo', 'status', 'lines'].every((k) => user.canViewField(order, k)) &&
    user.canViewField(order + 'Line', 'itemId') &&
    user.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query') &&
    ['code', 'name'].every((k) => user.canViewField(accessory ? 'materialAccessory' : 'materialItem', k))
  );
}

// 进度字段以采购单和来源的可读列为上限。逐行的来源范围、仓库和链路完整性仍由后端复核。
function sourceField(user: Access, accessory: boolean, key: string) {
  const order = accessory ? 'accessoryPurchase' : 'fabricPurchase';
  const see = (resource: string, ...fields: string[]) => fields.every((field) => user.canViewField(resource, field));
  const line = (...fields: string[]) => see(order + 'Line', ...fields);
  const original = (module: string) =>
    user.hasPermission('order:' + module.toLowerCase() + ':query') && see(module, 'orderNo', 'status', 'lines') && see(module + 'Line', 'itemId');
  switch (key) {
    case 'supplierName':
      return user.hasPermission('partner:supplier:query') && see('partnerSupplier', 'name') && see(order, 'partyId');
    case 'orderDate':
      return see(order, key);
    case 'productionNo':
      return line('productionNo') && original('productionOrder');
    case 'shares':
      return line('productionNo', 'quantity', 'demandShares') && original('productionOrder');
    case 'requisitionNo':
      return line('requisitionLineId', 'requisitionNo') && original(accessory ? 'accessoryRequisition' : 'fabricRequisition');
    case 'itemCode':
    case 'itemName':
    case 'spec':
    case 'color':
    case 'unitName':
    case 'po':
    case 'plannedQty':
    case 'dueDate':
      return line(key);
    case 'receivedQty':
    case 'stockInQty':
    case 'returnedQty':
    case 'rejectedReturnQty':
      return line('quantity', key);
    case 'transitQty':
      return line('quantity', 'receivedQty', 'transitQty');
    case 'lastReceiptDate':
      return line('quantity', 'receivedQty');
    case 'delayDays':
      return line('quantity', 'stockInQty', 'returnedQty', 'dueDate', 'receivedQty');
    case 'netQty':
    case 'pendingQty':
      return line('quantity', 'stockInQty', 'returnedQty');
    case 'qualifiedQty':
    case 'inspectedQty':
    case 'rejectedQty':
      return line('quantity', 'qualifiedQty');
    case 'reservedQty':
    case 'deliveredQty':
    case 'quantity':
      return line('quantity');
    default:
      return true;
  }
}

const derived: Record<string, string[]> = {
  netQty: ['stockInQty', 'returnedQty'],
  pendingQty: ['quantity', 'netQty'],
  transitQty: ['quantity', 'receivedQty'],
  delayDays: ['dueDate', 'lastReceiptDate', 'pendingQty'],
  qualifiedQty: ['inspectedQty', 'rejectedQty'],
};
export function access(user: Access, category: () => boolean | undefined = () => undefined) {
  const source = (flag: boolean) => sourceAllowed(user, flag);
  const allowed = () => user.permissionsReady && user.hasPermission('order:purchaseprogress:query') && (source(false) || source(true));
  const view = (field: string): boolean =>
    allowed() &&
    user.canViewField('purchaseProgress', field) &&
    (!Object.hasOwn(derived, field) || derived[field].every(view)) &&
    [false, true].some((flag) => (category() == null || category() === flag) && source(flag) && sourceField(user, flag, field));
  // 合并视图不能绕开任何一个可查询类别的导出权限。
  const can = (op: Operation | 'export' | 'history') => allowed() && user.hasPermission('order:purchaseprogress:' + op)
    && (op !== 'export' || [false, true].every((flag) => (category() != null && category() !== flag) || !source(flag)
      || user.hasPermission(flag ? 'order:accessorypurchase:export' : 'order:fabricpurchase:export')));
  const trace = (field: string) => view('traces') && user.canViewField('purchaseTrace', field);
  const write = (key: keyof Notes) => can('remark') && view('reviewed') && view(key) && user.canEditField('purchaseProgress', key);
  // 原采购仓库控制超时跟进和行结案，催复还要能查看本类别采购经办人。混合视图按选中行再核。
  const sourceAction = (op: Operation, accessory?: boolean) => {
    if (!['reply', 'cancelReply', 'remind', 'closeLine', 'reopenLine'].includes(op)) return true;
    return [false, true].some((flag) => {
      if ((category() != null && category() !== flag) || (accessory != null && accessory !== flag) || !source(flag)) return false;
      const order = flag ? 'accessoryPurchase' : 'fabricPurchase';
      return user.canViewField(order, 'warehouse') && (op !== 'remind' || user.canViewField(order, 'ownerId'));
    });
  };
  const authorized = (op: Operation) => {
    if (!can(op) || !view('reviewed') || !sourceAction(op)) return false;
    if (op === 'remark') return remarkKeys.some(write);
    if (op === 'reply' || op === 'cancelReply') {
      return view('replyRegisteredAt') && ['replyOverDays', 'replyPoints', 'replyReason'].every((key) => view(key) && user.canEditField('purchaseProgress', key));
    }
    if (op === 'closeLine' || op === 'reopenLine') {
      return view('lineClosedAt') && view('lineCloseReason') && user.canEditField('purchaseProgress', 'lineCloseReason');
    }
    if (op === 'remind') return view('replyRegisteredAt') && view('replyRemindedAt');
    return true;
  };
  return { source, allowed, view, can, trace, write, authorized, sourceAction };
}
export type ProgressAccess = ReturnType<typeof access>;
export const keywords = ['orderNo', 'itemCode', 'itemName', 'supplierName', 'productionNo', 'requisitionNo', 'po'] as const;
export function queryFor(input: ProgressQuery, rights: ProgressAccess, sourceKeys: string[] = []): ProgressQuery {
  const { view, source } = rights;
  const result: ProgressQuery = { pageNum: input.pageNum, pageSize: input.pageSize };
  if (input.noteFilter) result.noteFilter = input.noteFilter;
  if (!input.headerSort && !input.sourceSort && input.noteSort) {
    result.noteSort = input.noteSort;
    result.noteAsc = input.noteAsc;
  }
  if (input.orderId) result.orderId = input.orderId;
  if (view('accessoryFlag') && input.accessoryFlag != null && source(input.accessoryFlag)) {
    result.accessoryFlag = input.accessoryFlag;
    if (input.extensionFilter) result.extensionFilter = input.extensionFilter;
    // 仅在确定采购类型后使用本来源的可见列，切换来源不能继承同名排序。
    const field = input.headerSort?.field ?? input.sourceSort;
    if (field && sourceKeys.includes(field) && !Object.hasOwn(titles, field)) {
      result.sourceSort = field;
      result.sourceAsc = input.headerSort?.asc ?? input.sourceAsc;
    }
  }
  if (view('reviewed')) result.reviewed = input.reviewed;
  if (input.reminded != null && view('replyRemindedAt')) result.reminded = input.reminded;
  if (view('pendingQty')) {
    result.pending = input.pending;
    if (view('delayDays')) result.overdue = input.overdue;
  }
  if (keywords.some(view) && input.keyword?.trim()) result.keyword = input.keyword.trim();
  if (view('dueDate') && input.dateStart && input.dateEnd) {
    result.dateStart = input.dateStart;
    result.dateEnd = input.dateEnd;
  }
  const header = (key: string) => Object.hasOwn(titles, key) && !['accessoryFlag', 'reviewed'].includes(key) && view(key);
  if (input.headerSort && header(input.headerSort.field)) result.headerSort = { ...input.headerSort };
  if (input.headerFilters?.length) result.headerFilters = input.headerFilters.filter((f) => header(f.field)).map((f) => ({ ...f }));
  return result;
}

export function blockedReason(op: Operation, rows: ProgressRow[], rights: ProgressAccess) {
  if (!rights.authorized(op)) return '无操作权限';
  if (!rows.length) return '请先选择采购明细';
  if (rows.length > 100) return '一次最多处理 100 行';
  if (new Set(rows.map((row) => row.id)).size !== rows.length) return '采购明细重复，请刷新';
  if (rows.some((row) => !row.id || row.version == null || row.revision == null || row.reviewed == null)) return '明细状态不完整，请刷新核对';
  if (rows.some((row) => row.canOperate !== true || (row.accessoryFlag != null && !rights.source(row.accessoryFlag)))) return '所选明细包含只读记录';
  if (rows.some((row) => !rights.sourceAction(op, row.accessoryFlag))) return '请核对所选采购类别的仓库或经办人查看权限';
  if (rows.some((row) => row.reviewed !== (op === 'unreview'))) return op === 'unreview' ? '请选择已复核的明细' : '请先取消复核或只选择未复核明细';
  if (op === 'reopenLine' && rows.some((row) => !row.lineClosedAt)) return '请选择已结案的采购行';
  if (['reply', 'remind', 'closeLine'].includes(op) && rows.some((row) => !!row.lineClosedAt)) return '该采购行已结案';
  if (['closeLine', 'reopenLine'].includes(op) && rows.some((row) => row.status === 'CLOSED')) return '请先反结案采购单';
  if (op === 'reply' && rows.some((row) => !!row.replyRegisteredAt)) return '请选择尚未登记超时的明细';
  if ((op === 'cancelReply' || op === 'remind') && rows.some((row) => !row.replyRegisteredAt)) return '请选择已登记超时的明细';
  if ((op === 'reply' || op === 'remind') && rows.some((row) => row.status === 'CLOSED')) return '已结案的采购单不能登记或催复';
  return '';
}

// 保留字符串主键、双版本和显式清空。复核请求不能夹带未经提交的备注。
export function updates(op: Operation, rows: ProgressRow[], rights: ProgressAccess, notes?: Record<Id, Notes>, reply?: Reply): UpdateRow[] {
  if (blockedReason(op, rows, rights)) return [];
  const result: UpdateRow[] = [];
  for (const row of rows) {
    const data: UpdateRow = { id: row.id, version: row.version!, revision: row.revision! };
    if (op === 'remark') {
      const draft = notes?.[row.id];
      if (!draft) continue;
      let changed = false;
      for (const field of remarkKeys) {
        if (!Object.hasOwn(draft, field) || !rights.write(field)) continue;
        const value = draft[field] ?? '';
        if ((row[field] ?? '') === value) continue;
        if (value.length > 500) return [];
        data[field] = value;
        changed = true;
      }
      if (!changed) continue;
    }
    if (op === 'reply') {
      if (!reply || !Number.isInteger(reply.replyOverDays) || !reply.replyOverDays || reply.replyOverDays < 1 || reply.replyOverDays > 99999) return [];
      if (reply.replyPoints && !/^\d{1,8}(?:\.\d{1,4})?$/.test(reply.replyPoints)) return [];
      if ((reply.replyReason?.length ?? 0) > 500) return [];
      data.replyOverDays = reply.replyOverDays;
      if (reply.replyPoints) data.replyPoints = reply.replyPoints;
      if (reply.replyReason?.trim()) data.replyReason = reply.replyReason.trim();
    }
    if (op === 'closeLine' && reply?.lineCloseReason?.trim()) {
      if (reply.lineCloseReason.length > 500) return [];
      data.lineCloseReason = reply.lineCloseReason.trim();
    }
    result.push(data);
  }
  return result;
}
