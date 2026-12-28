import type { Id } from '/@/types/id';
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
export const historyFields = { action: '操作', operatorName: '操作人', operationTime: '操作时间', ...reviewFields, ...remarks };
export const traceFields = {
  kind: '来源类型',
  number: '来源单号',
  status: '状态',
  bizDate: '业务日期',
  batch: '批次',
  quantity: '数量',
  rejected: '不合格',
};
export const titles = { ...identities, ...quantities, ...reviewFields, ...remarks };
export type Trace = { id: Id } & Partial<Record<keyof typeof traceFields, string>>;
export type ProgressRow = {
  id: Id;
  orderId?: Id;
  version?: number;
  revision?: number;
  accessoryFlag?: boolean;
  reviewed?: boolean;
  canOperate?: boolean;
  delayDays?: number;
  traces?: Trace[];
  extensions?: Values;
} & Partial<Record<Exclude<keyof typeof titles | keyof typeof historyFields, 'reviewed' | 'accessoryFlag' | 'delayDays'>, string>>;
export interface ProgressQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  orderId?: Id;
  accessoryFlag?: boolean;
  reviewed?: boolean;
  overdue?: boolean;
  pending?: boolean;
  keyword?: string;
  dateStart?: string;
  dateEnd?: string;
  extensionFilter?: string;
}
export type UpdateRow = { id: Id; version: number; revision: number } & Notes;
export type Operation = 'review' | 'unreview' | 'remark';
export const operations = { review: '复核', unreview: '取消复核', remark: '保存备注' };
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
  const can = (op: Operation | 'export' | 'history') => allowed() && user.hasPermission('order:purchaseprogress:' + op);
  const trace = (field: string) => view('traces') && user.canViewField('purchaseTrace', field);
  const write = (key: keyof Notes) => can('remark') && view('reviewed') && view(key) && user.canEditField('purchaseProgress', key);
  const authorized = (op: Operation) => can(op) && view('reviewed') && (op !== 'remark' || remarkKeys.some(write));
  return { source, allowed, view, can, trace, write, authorized };
}
export type ProgressAccess = ReturnType<typeof access>;
export const keywords = ['orderNo', 'itemCode', 'itemName', 'supplierName', 'productionNo', 'requisitionNo', 'po'] as const;
export function queryFor(input: ProgressQuery, rights: ProgressAccess): ProgressQuery {
  const { view, source } = rights;
  const result: ProgressQuery = { pageNum: input.pageNum, pageSize: input.pageSize };
  if (input.orderId) result.orderId = input.orderId;
  if (view('accessoryFlag') && input.accessoryFlag != null && source(input.accessoryFlag)) {
    result.accessoryFlag = input.accessoryFlag;
    if (input.extensionFilter) result.extensionFilter = input.extensionFilter;
  }
  if (view('reviewed')) result.reviewed = input.reviewed;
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
  if (rows.some((row) => row.reviewed !== (op === 'unreview'))) return op === 'unreview' ? '请选择已复核的明细' : '请先取消复核或只选择未复核明细';
  return '';
}

// 保留字符串主键、双版本和显式清空。复核请求不能夹带未经提交的备注。
export function updates(op: Operation, rows: ProgressRow[], rights: ProgressAccess, notes?: Record<Id, Notes>): UpdateRow[] {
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
    result.push(data);
  }
  return result;
}
