import type { Id } from '/@/types/id';
import type { NoteQuery, NoteRow } from '/@/components/business/report-note/notes';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import { displayDecimal } from '/@/lib/decimal';
import { canQueryItem, itemStageAccess } from '/@/api/business/product/item/item-stage';
import { canReadOrderSku, canReadSalesSku } from '/@/api/business/order/production-sku';

export const trackPath = '/business/track/list';
export const dimensions = { itemCode: '款号', itemName: '款名', po: 'PO', color: '颜色', size: '尺码' };
export const factoryFields = ['factoryName', 'orderCount', 'itemCount', 'quantity', 'issuedQty', 'scheduledQty', 'reportedQty', 'outsourcedQty',
  'stockInQty', 'pendingQty', 'completionRate'];
export const quantities = {
  completionRate: '完工率',
  quantity: '订单数量',
  stockInQty: '成品净入库',
  pendingQty: '待完工',
  issuedQty: '已下达',
  scheduledQty: '已审排产量',
  reportedQty: '报工合格',
  outsourcedQty: '外协净收',
};
const skuTitles = {
  skuBarcode: '订单规格条码',
  salesSkuBarcode: '来源销售规格',
  colorCode: '色号',
  lineDueDate: '明细交期',
  cycleDays: '生产周期（天）',
  price: '单价',
};
export const titles = {
  orderNo: '生产单号',
  ...dimensions,
  ...skuTitles,
  dueDate: '交货日期',
  factoryName: '指定加工厂',
  orderCount: '订单数',
  itemCount: '款数',
  factoryDueDate: '工厂交期',
  nodeName: '跟踪节点',
  plannedDate: '节点计划日期',
  actualDate: '节点完成日期',
  nodeState: '节点进度',
  nodeRemark: '节点跟单备注',
  overdue: '逾期未完',
  ready: '齐料状态',
  completed: '完工状态',
  ...quantities,
  lastScheduledDate: '末次已审排产日',
  materialCount: '用料项数',
  readyCount: '齐料项数',
  externalNo: '外部单号',
  orderDate: '开单日期',
  status: '订单状态',
};
export const materialTitles = {
  itemCode: '物料编码',
  itemName: '物料名称',
  shortageQty: '缺料量',
  unitName: '单位',
  ready: '齐料状态',
  plannedQty: '计划用量',
  suppliedQty: '已满足',
  usageName: '使用部位',
  singleQty: '单件用量',
  availableSets: '可支持件数',
  spec: '规格',
  color: '颜色',
};
export const orderFields = Object.keys(titles) as (keyof typeof titles)[];
export const detailFields = [...Object.keys(dimensions), 'factoryDueDate', 'ready', 'completed', ...Object.keys(quantities), 'lastScheduledDate', 'overdue'];
export const states = { completed: ['未完工', '已完工'], ready: ['未齐料', '已齐料'], overdue: ['否', '已逾期'] };
export type TrackMaterial = { id: Id; productionLineId?: Id; ready?: boolean } & Partial<
  Record<Exclude<keyof typeof materialTitles, 'ready'>, string>
>;
/** 一张订单的已过账自制整件入库行。行键与生产配码键均由服务端按字符串给出。 */
export interface SelfReceipt {
  id: Id;
  productionLineId: Id;
  date?: string | null;
  number: string;
  sequence: number;
  progressNumber: string;
  mpsNumber?: string | null;
  mpsSeq?: number | null;
  quantity: string;
}

export type TrackRow = {
  canOperate?: boolean;
  id: Id;
  orderId: Id;
  skuId?: Id;
  skuRecorded?: boolean;
  cycleDays?: number;
  orderCount?: number;
  itemCount?: number;
  readyCount?: number;
  materialCount?: number;
  lines?: TrackRow[];
  materials?: TrackMaterial[];
  selfReceipts?: SelfReceipt[];
  extensions?: Values;
} & NoteRow & Partial<Record<keyof typeof states, boolean>> &
  Partial<Record<Exclude<keyof typeof titles, keyof typeof states | 'readyCount' | 'materialCount' | 'orderCount' | 'itemCount' | 'cycleDays'>, string>>;
export interface TrackQuery extends HeaderQuery, NoteQuery {
  pageNum: number;
  pageSize: number;
  orderId?: Id;
  keyword?: string;
  split?: boolean;
  skuDetail?: boolean;
  byFactory?: boolean;
  factoryId?: Id;
  ready?: boolean;
  completed?: boolean;
  overdue?: boolean;
  milestoneName?: string;
  milestoneLate?: boolean;
  dateStart?: string;
  dateEnd?: string;
  extensionFilter?: string;
  sourceSort?: string;
  sourceAsc?: boolean;
}
interface Access {
  permissionsReady: boolean;
  hasPermission: (code: string) => boolean;
  canViewField: (resource: string, field: string) => boolean;
}
export function access(user: Access, split: () => boolean = () => false) {
  const source = (key: string) => user.canViewField('productionOrder', key);
  const line = (key: string) => user.canViewField('productionOrderLine', key);
  const allowed = () =>
    user.permissionsReady &&
    user.hasPermission('order:track:query') &&
    user.hasPermission('order:productionorder:query') &&
    canQueryItem(user) &&
    user.canViewField('productItem', 'code') &&
    user.canViewField('productItem', 'name') &&
    source('orderNo') &&
    source('status') &&
    source('lines') &&
    line('itemId');
  const fields = (resource: string, keys: string[]) => keys.every((key) => user.canViewField(resource, key));
  // 各进度量沿各自的来源核验，旧单未关联制单也可能有合法的排产或报工。
  const canIssue = () => user.hasPermission('mps:order:query') && source('adjustmentStatus') && line('quantity') &&
    fields('mpsOrder', ['number', 'status', 'productionId', 'lines', 'productionLineId', 'quantity']);
  const canSchedule = () => user.hasPermission('supply:schedule:query') && fields('supplySchedule', ['number', 'status', 'productionId']);
  const canReport = () => canSchedule() && user.hasPermission('supply:progress:query') && line('quantity') &&
    fields('supplyProgress', ['number', 'status', 'quantity', 'rejected', 'sourceId']);
  const warehouse = () => user.hasPermission('basic:warehouse:query') && fields('basicWarehouse', ['code', 'name']);
  const canOutsource = () => warehouse() && ['Process', 'Processin', 'Processreturn'].every((name) =>
    user.hasPermission('cooperation:' + name.toLowerCase() + ':query') &&
    fields('cooperation' + name, ['status', 'lines', 'quantity', 'lineType',
      ...(name === 'Process' ? ['productionLineId'] : ['warehouseId', 'sourceLineId'])]));
  // 这里只判断字段。订单范围及各计量来源的可见范围由服务端逐行复核，缺值不折算成零。
  function material(key: string): boolean {
    if (!view('materials') || !user.canViewField('orderTrackMaterial', key)) return false;
    if (key === 'ready' || key === 'shortageQty') return material('plannedQty') && material('suppliedQty');
    if (key === 'suppliedQty') return true;
    if (key === 'availableSets') return material('singleQty') && material('suppliedQty');
    if (key === 'usageName' || key === 'singleQty') {
      return user.canViewField('materialPlanLine', key) && user.canViewField('productionOrderBom', key === 'singleQty' ? 'quantity' : key);
    }
    return user.canViewField('materialPlanLine', key) || (key === 'color' && user.canViewField('materialPlanLine', 'colorCode'));
  }
  function view(key: string): boolean {
    if (!allowed()) return false;
    if (key === 'orderCount') return view('factoryName');
    if (key === 'itemCount') return view('factoryName') && view('itemCode') && source('itemSummary');
    // 来源列映射原单字段，不用报表中的同名业务字段代替。
    if (key === 'factoryName') {
      return view('orderNo') && source('factoryId') && user.hasPermission('partner:factory:query')
        && ['code', 'name'].every((name) => user.canViewField('partnerFactory', name));
    }
    if (key === 'skuBarcode') return view('lines') && canReadOrderSku(user);
    if (key === 'salesSkuBarcode') return view('lines') && canReadSalesSku(user);
    if (key === 'colorCode' || key === 'price') return view('skuBarcode') && line(key);
    if (key === 'lineDueDate') return view('skuBarcode') && line('dueDate');
    if (key === 'cycleDays') return view('skuBarcode') && source('cycleDays');
    if (key === 'factoryDueDate') return view('lines') && line('factoryDueDate');
    if (['nodeName', 'nodeState', 'nodeRemark', 'actualDate', 'plannedDate'].includes(key)) {
      const node = (name: string) => user.canViewField('productionOrderMilestone', name);
      return view('orderNo') && source('milestones') && node('nodeName') && node('actualDate')
        && (key !== 'nodeRemark' || node('remark')) && (!['nodeState', 'plannedDate'].includes(key) || node('plannedDate'));
    }
    if (!user.canViewField('orderTrack', key)) return false;
    switch (key) {
      case 'externalNo':
      case 'orderDate':
        return source(key);
      case 'dueDate':
        return source('deliveryDate');
      case 'itemCode':
      case 'itemName':
        return line(key) && (split() || source('itemSummary'));
      case 'po':
        return line(key) && (split() || source('poSummary'));
      case 'color':
        return line(key);
      case 'quantity':
        return line(key) && (split() || source('totalQty'));
      case 'size':
        return line('sizeName');
      case 'issuedQty':
        return canIssue();
      case 'reportedQty':
        return canReport();
      case 'outsourcedQty':
        return canOutsource();
      case 'stockInQty':
        return canReport() && canOutsource() && user.hasPermission('stock:selfin:query') &&
          fields('stockSelfin', ['status', 'lines', 'warehouseId', 'progressId', 'quantity']);
      case 'scheduledQty':
        return canSchedule() && user.canViewField('supplySchedule', 'quantity');
      case 'lastScheduledDate':
        return view('scheduledQty') && user.canViewField('supplySchedule', 'bizDate');
      case 'pendingQty':
      case 'completionRate':
      case 'completed':
        return view('quantity') && view('stockInQty');
      case 'overdue':
        return view('completed') && view('dueDate');
      case 'materials':
        return (
          user.hasPermission('order:materialplan:query') &&
          ['plannedQty', 'issuedQty', 'offsetQty'].every((field) => user.canViewField('materialPlanLine', field))
        );
      case 'materialCount':
        return view('materials');
      case 'readyCount':
        return material('ready');
      case 'ready':
        return view('materialCount') && view('readyCount');
      default:
        return true;
    }
  }
  return {
    allowed,
    canIssue,
    view,
    // 自制净入库与外协形成可反算关系，只有四类指标及单号、日期交集可读时才显示逐笔入口。
    selfReceipts: () => ['orderNo', 'lines', 'stockInQty', 'reportedQty', 'outsourcedQty'].every(view) &&
      fields('stockSelfin', ['number', 'date', 'styleId']),
    // 仅已挂制单的报工才需要这组关联，不要求历史直接报工补挂制单。
    receiptMps: () => canIssue() && user.canViewField('stockSelfin', 'mpsLineId') &&
      user.canViewField('supplyProgress', 'mpsLineId') && user.canViewField('supplySchedule', 'mpsLineId'),
    canExport: () => allowed() && user.hasPermission('order:track:export') && user.hasPermission('order:productionorder:export'),
    material,
    plan: (status?: string) =>
      view('orderNo') &&
      view('status') &&
      ['APPROVED', 'FINANCED'].includes(status || '') &&
      user.hasPermission('order:materialplan:query') &&
      user.canViewField('materialPlan', 'orderNo'),
    schedule: () => view('orderNo') && user.hasPermission('supply:schedule:query') && user.canViewField('supplySchedule', 'productionId'),
    tasks: () => view('orderNo') && source('adjustmentStatus') && user.hasPermission('order:task:query') && user.canViewField('orderTask', 'productionId'),
  };
}
/** 监听有效授权而非页面选中的模式。授权改变时不得沿用旧整单、配码行、齐料和工厂筛选。 */
export function trackScope(user: Access) {
  const summary = access(user);
  const detail = access(user, () => true);
  return () => {
    const stage = itemStageAccess(user);
    return [stage.formal, stage.design, summary.allowed(), summary.tasks(), summary.view('lines'), summary.selfReceipts(), summary.receiptMps(),
      ...orderFields.map(summary.view), ...detailFields.map(detail.view)].join(',');
  };
}

export const canTrack = (row?: { id?: Id; status?: string }) => !!row?.id && ['APPROVED', 'FINANCED', 'CLOSED'].includes(row.status || '');
export function dataKeys(split: boolean, view: (key: string) => boolean, skuDetail = false) {
  return orderFields.filter((key) => (!Object.hasOwn(skuTitles, key) || (split && skuDetail && view('skuBarcode'))) &&
    !['orderCount', 'itemCount'].includes(key) && view(key) && ((split && view('lines')) || !['color', 'size'].includes(key)));
}
export const isNumeric = (key: string) =>
  Object.hasOwn(quantities, key) ||
  ['cycleDays', 'price', 'orderCount', 'itemCount', 'readyCount', 'materialCount', 'plannedQty', 'suppliedQty', 'shortageQty', 'singleQty', 'availableSets'].includes(key);
export function trackColumn(key: string, material = false, local = false) {
  const labels: Record<string, string> = material ? materialTitles : titles;
  return {
    title: labels[key],
    dataIndex: key,
    width: ['orderNo', 'externalNo', 'itemCode', 'itemName', 'skuBarcode', 'salesSkuBarcode'].includes(key) ? 192 : key === 'completionRate' ? 144 : 126,
    align: isNumeric(key) ? 'right' : undefined,
    headerQuery: !local && Object.hasOwn(states, key) ? 'resize' : true,
  };
}
export function formatted(key: string, value: unknown) {
  if (value == null || value === '') return '—';
  if (Object.hasOwn(states, key)) return typeof value === 'boolean' ? states[key as keyof typeof states][value ? 1 : 0] : '—';
  if (isNumeric(key)) return displayDecimal(value) + (key === 'completionRate' ? '%' : '');
  return value;
}

export function queryFor(input: TrackQuery, view: (key: string) => boolean, sourceKeys: string[] = []): TrackQuery {
  const byFactory = !!input.byFactory && view('factoryName');
  const split = !byFactory && !!input.split && view('lines');
  const skuDetail = split && !!input.skuDetail && view('skuBarcode');
  const visible = new Set<string>(byFactory ? factoryFields.filter(view) : dataKeys(split, view, skuDetail).filter((key) => !Object.hasOwn(states, key)));
  // 列头交互和已应用的导出条件使用同一份可见来源目录。
  const source = input.headerSort?.field ?? input.sourceSort;
  const dynamic = !byFactory && source && sourceKeys.includes(source) && !Object.hasOwn(titles, source);
  return {
    pageNum: input.pageNum,
    pageSize: input.pageSize,
    split,
    ...(skuDetail ? { skuDetail: true } : {}),
    ...(split && input.noteFilter ? { noteFilter: input.noteFilter } : {}),
    ...(split && !input.headerSort && !dynamic && input.noteSort ? { noteSort: input.noteSort, noteAsc: input.noteAsc } : {}),
    ...(byFactory ? { byFactory: true } : {}),
    ...(input.factoryId && !byFactory && view('factoryName') ? { factoryId: input.factoryId } : {}),
    orderId: input.orderId,
    keyword: skuDetail || (!input.skuDetail && ['orderNo', 'externalNo', 'itemCode', 'itemName', 'po'].some(view))
      ? input.keyword?.trim() || undefined : undefined,
    ready: view('ready') ? input.ready : undefined,
    completed: view('completed') ? input.completed : undefined,
    overdue: view('overdue') ? input.overdue : undefined,
    milestoneName: view('nodeName') ? input.milestoneName?.trim() || undefined : undefined,
    milestoneLate: view('nodeState') ? input.milestoneLate : undefined,
    dateStart: view('dueDate') ? input.dateStart : undefined,
    dateEnd: view('dueDate') ? input.dateEnd : undefined,
    extensionFilter: input.extensionFilter,
    ...(dynamic ? { sourceSort: source, sourceAsc: input.headerSort?.asc ?? input.sourceAsc } : {}),
    headerSort: input.headerSort && visible.has(input.headerSort.field) ? input.headerSort : undefined,
    headerFilters: input.headerFilters?.filter(({ field }) => visible.has(field)),
  };
}
