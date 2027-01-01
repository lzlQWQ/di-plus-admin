import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { NoteValue, NoteQuery } from '/@/components/business/report-note/notes';
import type { Values } from '/@/components/business/design/page-design';

export const amounts = {
  totalAmount: '总成本',
  unitCost: '单件成本',
  fabricAmount: '面料金额',
  accessoryAmount: '辅料金额',
  laborAmount: '报工费用',
  cooperationAmount: '外协费用',
  otherAmount: '其他费用',
};
export const titles = {
  number: '制单号',
  confirmed: '核算状态',
  date: '开单日期',
  totalQuantity: '制单数量',
  ...amounts,
  operatorName: '操作人',
  operationTime: '操作时间',
};
export const lineTitles = {
  kind: '类别',
  sourceNo: '来源单号',
  name: '项目',
  quantity: '净数量',
  price: '单价',
  amount: '金额',
  issue: '缺项原因',
};

export type CostLine = Partial<Record<keyof typeof lineTitles, string>> & { sourceId?: Id; kindCode?: string };
export type CostRow = Partial<Record<Exclude<keyof typeof titles, 'confirmed'>, string>> & {
  note?: NoteValue;
  id: Id;
  version?: number;
  revision?: number;
  confirmed?: boolean;
  collected?: boolean;
  canOperate?: boolean;
  extensions?: Values;
  fingerprint?: string;
  changed?: boolean;
  issues?: string[];
  lines?: CostLine[];
};
export type Operation = 'confirm' | 'revoke';
export type CostUpdate = { id: Id; version: number; revision: number; fingerprint?: string };
export interface CostQuery extends HeaderQuery, NoteQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  mpsId?: Id;
  confirmed?: boolean;
  startDate?: string;
  endDate?: string;
  extensionFilter?: string;
  sourceSort?: string;
  sourceAsc?: boolean;
}
interface Reader {
  permissionsReady: boolean;
  hasPermission: (permission: string) => boolean;
  canViewField: (resource: string, field: string) => boolean;
}

export function costAccess(user: Reader) {
  const see = (resource: string, ...fields: string[]) => fields.every((key) => user.canViewField(resource, key));
  const allowed = () =>
    user.permissionsReady &&
    user.hasPermission('mps:cost:query') &&
    user.hasPermission('mps:order:query') &&
    see('mpsOrder', 'status', 'productionId', 'lines') &&
    user.hasPermission('order:productionorder:query') &&
    see('productionOrder', 'orderNo', 'status', 'adjustmentStatus', 'lines') &&
    see('productionOrderLine', 'itemId') &&
    user.hasPermission('product:item:query') &&
    see('productItem', 'code');
  const can = (op: Operation | 'history' | 'export') =>
    allowed() && user.hasPermission('mps:cost:' + op) && (op !== 'export' || user.hasPermission('mps:order:export'));
  const priced = () => see('mpsCostLine', 'quantity', 'price', 'amount');
  const view = (key: string): boolean => {
    if (!allowed() || !see('mpsCost', key)) return false;
    if (key === 'date' || key === 'number') return see('mpsOrder', key);
    if (key === 'totalQuantity') return see('mpsOrder', 'totalQuantity', 'quantity') && see('productionOrderLine', 'quantity');
    if (key === 'issues') return see('mpsCostLine', 'issue');
    if (key === 'unitCost') return view('totalQuantity') && view('totalAmount');
    if (key === 'totalAmount')
      return priced() && see('mpsCost', 'fabricAmount', 'accessoryAmount', 'laborAmount', 'cooperationAmount', 'otherAmount');
    return !Object.hasOwn(amounts, key) || priced();
  };
  const line = (key: string) => view('lines') && see('mpsCostLine', key) && (key !== 'amount' || priced());
  const complete = () =>
    ['confirmed', 'totalQuantity', 'changed', 'issues', ...Object.keys(amounts)].every(view) &&
    [...Object.keys(lineTitles), 'kindCode'].every(line);
  const authorized = (op: Operation) => can(op) && complete();
  const allocations = () =>
    allowed() && complete() && view('number') && user.hasPermission('mps:cost:allocation') && user.hasPermission('cost:share:query') &&
    see('mpsCostClosure', 'state', 'allocated', 'totalAmount', 'unitCost', 'sources') &&
    see('costShare', 'number', 'date', 'status', 'amount', 'expense', 'adjustment', 'projects', 'byQuantity') &&
    see('costShareProject', 'mpsId', 'number', 'cost', 'quantity', 'allocated');
  return { allowed, can, view, line, authorized, allocations };
}
export type CostAccess = ReturnType<typeof costAccess>;

export function costQuery(
  input: CostQuery,
  access: CostAccess,
  sourceColumns: readonly { dataIndex: string; headerFilterGroup?: string }[] = []
) {
  const query: CostQuery = { pageNum: input.pageNum, pageSize: input.pageSize };
  if (input.mpsId) query.mpsId = input.mpsId;
  if (access.view('number') && input.keyword?.trim()) query.keyword = input.keyword.trim();
  if (access.view('confirmed') && input.confirmed != null) query.confirmed = input.confirmed;
  if (access.view('date') && input.startDate && input.endDate) {
    query.startDate = input.startDate;
    query.endDate = input.endDate;
  }
  if (access.allowed() && input.extensionFilter) query.extensionFilter = input.extensionFilter;
  if (access.allowed() && input.noteFilter) query.noteFilter = input.noteFilter;
  if (access.allowed() && input.noteSort && input.noteAsc != null && !input.headerSort) {
    query.noteSort = input.noteSort;
    query.noteAsc = input.noteAsc;
  }
  const header = (key: string) => key !== 'confirmed' && Object.hasOwn(titles, key) && access.view(key);
  if (input.headerFilters?.length) query.headerFilters = input.headerFilters.filter((f) => header(f.field)).map((f) => ({ ...f }));
  if (input.headerSort && header(input.headerSort.field)) query.headerSort = { ...input.headerSort };
  else if (
    input.headerSort &&
    access.allowed() &&
    sourceColumns.some((c) => c.headerFilterGroup === 'mpsOrder' && c.dataIndex === input.headerSort?.field)
  ) {
    query.sourceSort = input.headerSort.field;
    query.sourceAsc = input.headerSort.asc;
  }
  return query;
}

// 确认只提交本次试算得到的版本与指纹，不取列表中的历史金额，也不在浏览器重算。
export function costUpdate(action: Operation, row: CostRow, rights: CostAccess): CostUpdate | undefined {
  if (!rights.authorized(action) || row.canOperate !== true || !row.id || row.version == null || row.revision == null) return;
  const { id, version, revision } = row;
  if (action === 'revoke') return row.confirmed === true ? { id, version, revision } : undefined;
  if (row.confirmed !== false || !row.fingerprint || row.issues?.length !== 0 || row.totalAmount == null || row.unitCost == null) return;
  return { id, version, revision, fingerprint: row.fingerprint };
}

// 生产退料 Refund 与外协退料 refund 是不同来源，不能通过大小写转换匹配。
const sources = {
  Issue: 'supplyIssue',
  Extra: 'supplyExtra',
  Refund: 'supplyRefund',
  Progress: 'supplyProgress',
  Accept: 'supplyAccept',
  process: 'cooperationProcess',
  processin: 'cooperationProcessin',
  processreturn: 'cooperationProcessreturn',
  fabricpick: 'cooperationFabricpick',
  accessorypick: 'cooperationAccessorypick',
  consume: 'cooperationConsume',
  refund: 'cooperationRefund',
  settle: 'cooperationSettle',
  factoryreject: 'stockFactoryreject',
} as const;

export function sourceModule(line: CostLine, rights: CostAccess) {
  const code = line.kindCode;
  if (!line.sourceId || !line.sourceNo || !code || !Object.hasOwn(sources, code) || !rights.line('kindCode') || !rights.line('sourceNo')) return;
  return sources[code as keyof typeof sources];
}

export const closureTitles = {
  PENDING: '待采集',
  COLLECTED: '已采集',
  CLOSED: '已结案',
  REOPENED: '已解结',
} as const;
export const closureActions = { aggregate: '采集分摊费用', close: '核算结案', reopen: '核算解结' } as const;
export type ClosureAction = keyof typeof closureActions;
export type ClosureState = keyof typeof closureTitles;
export type ClosureSource = { number: string; date: string; status: 'APPROVED' | 'POSTED'; allocated: string };
export interface CostClosure {
  id: Id;
  number: string;
  revision: number;
  seq: number;
  version?: number;
  fingerprint?: string;
  state: ClosureState;
  current?: boolean;
  totalQuantity: string;
  baseAmount: string;
  allocated: string;
  totalAmount: string;
  unitCost: string;
  sources: ClosureSource[];
  reason?: string;
  operationTime?: string;
}
export type ClosureUpdate = Required<Pick<CostClosure, 'id' | 'version' | 'revision' | 'seq' | 'fingerprint'>>;
export function closureAction(row?: CostClosure): ClosureAction | undefined {
  if (!row || !row.fingerprint || row.version == null || row.seq < 0 || row.revision < 1 || !Object.hasOwn(closureTitles, row.state)) return;
  if (row.state === 'CLOSED') return 'reopen';
  if (row.current === false) return 'aggregate';
  if (row.state === 'COLLECTED' && row.current === true) return 'close';
}

// 只回传定位和并发条件，不提交服务器返回的数量、成本、分摊明细或历史说明。
export function closureUpdate(row: CostClosure, action: ClosureAction): ClosureUpdate | undefined {
  const { id, version, revision, seq, fingerprint } = row;
  if (!id || !fingerprint || version == null || action !== closureAction(row)) return;
  return { id, version, revision, seq, fingerprint };
}
export function closureReadback(request: ClosureUpdate, action: ClosureAction, result?: CostClosure) {
  const expected = { aggregate: 'COLLECTED', close: 'CLOSED', reopen: 'REOPENED' } as const;
  return !!result && result.id === request.id && result.revision === request.revision && result.seq === request.seq + 1 &&
    result.state === expected[action] && (action === 'reopen' || result.fingerprint === request.fingerprint) &&
    (action !== 'aggregate' || result.current === true);
}
