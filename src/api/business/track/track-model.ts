import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import { displayDecimal } from '/@/lib/decimal';

export const trackPath = '/business/track/list';
export const dimensions = { itemCode: '款号', itemName: '款名', po: 'PO', color: '颜色', size: '尺码' };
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
export const titles = {
  orderNo: '生产单号',
  ...dimensions,
  dueDate: '交货日期',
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
  spec: '规格',
  color: '颜色',
};
export const orderFields = Object.keys(titles) as (keyof typeof titles)[];
export const detailFields = [...Object.keys(dimensions), 'ready', 'completed', ...Object.keys(quantities), 'lastScheduledDate', 'overdue'];
export const states = { completed: ['未完工', '已完工'], ready: ['未齐料', '已齐料'], overdue: ['否', '已逾期'] };
export type TrackMaterial = { id: Id; productionLineId?: Id; ready?: boolean } & Partial<
  Record<Exclude<keyof typeof materialTitles, 'ready'>, string>
>;
export type TrackRow = {
  id: Id;
  orderId: Id;
  readyCount?: number;
  materialCount?: number;
  lines?: TrackRow[];
  materials?: TrackMaterial[];
  extensions?: Values;
} & Partial<Record<keyof typeof states, boolean>> &
  Partial<Record<Exclude<keyof typeof titles, keyof typeof states | 'readyCount' | 'materialCount'>, string>>;
export interface TrackQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  orderId?: Id;
  keyword?: string;
  split?: boolean;
  ready?: boolean;
  completed?: boolean;
  overdue?: boolean;
  dateStart?: string;
  dateEnd?: string;
  extensionFilter?: string;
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
    user.hasPermission('product:item:query') &&
    user.canViewField('productItem', 'code') &&
    user.canViewField('productItem', 'name') &&
    source('orderNo') &&
    source('status') &&
    source('lines') &&
    line('itemId');
  // 这里只判断字段。订单范围及各计量来源的可见范围由服务端逐行复核，缺值不折算成零。
  function material(key: string): boolean {
    if (!view('materials') || !user.canViewField('orderTrackMaterial', key)) return false;
    if (key === 'ready' || key === 'shortageQty') return material('plannedQty') && material('suppliedQty');
    if (key === 'suppliedQty') return true;
    return user.canViewField('materialPlanLine', key) || (key === 'color' && user.canViewField('materialPlanLine', 'colorCode'));
  }
  function view(key: string): boolean {
    if (!allowed() || !user.canViewField('orderTrack', key)) return false;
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
      case 'scheduledQty':
        return (
          user.hasPermission('supply:schedule:query') &&
          ['number', 'status', 'productionId', 'quantity'].every((field) => user.canViewField('supplySchedule', field))
        );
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
    view,
    canExport: () => allowed() && user.hasPermission('order:track:export') && user.hasPermission('order:productionorder:export'),
    material,
    plan: (status?: string) =>
      view('orderNo') &&
      view('status') &&
      ['APPROVED', 'FINANCED'].includes(status || '') &&
      user.hasPermission('order:materialplan:query') &&
      user.canViewField('materialPlan', 'orderNo'),
    schedule: () => view('orderNo') && user.hasPermission('supply:schedule:query') && user.canViewField('supplySchedule', 'productionId'),
  };
}
export const canTrack = (row?: { id?: Id; status?: string }) => !!row?.id && ['APPROVED', 'FINANCED', 'CLOSED'].includes(row.status || '');
export function dataKeys(split: boolean, view: (key: string) => boolean) {
  return orderFields.filter((key) => view(key) && ((split && view('lines')) || !['color', 'size'].includes(key)));
}
export const isNumeric = (key: string) =>
  Object.hasOwn(quantities, key) || ['readyCount', 'materialCount', 'plannedQty', 'suppliedQty', 'shortageQty'].includes(key);
export function trackColumn(key: string, material = false, local = false) {
  const labels: Record<string, string> = material ? materialTitles : titles;
  return {
    title: labels[key],
    dataIndex: key,
    width: ['orderNo', 'externalNo', 'itemCode', 'itemName'].includes(key) ? 192 : key === 'completionRate' ? 144 : 126,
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

export function queryFor(input: TrackQuery, view: (key: string) => boolean): TrackQuery {
  const split = !!input.split && view('lines');
  const visible = new Set<string>(dataKeys(split, view).filter((key) => !Object.hasOwn(states, key)));
  return {
    pageNum: input.pageNum,
    pageSize: input.pageSize,
    split,
    orderId: input.orderId,
    keyword: ['orderNo', 'externalNo', 'itemCode', 'itemName', 'po'].some(view) ? input.keyword?.trim() || undefined : undefined,
    ready: view('ready') ? input.ready : undefined,
    completed: view('completed') ? input.completed : undefined,
    overdue: view('overdue') ? input.overdue : undefined,
    dateStart: view('dueDate') ? input.dateStart : undefined,
    dateEnd: view('dueDate') ? input.dateEnd : undefined,
    extensionFilter: input.extensionFilter,
    headerSort: input.headerSort && visible.has(input.headerSort.field) ? input.headerSort : undefined,
    headerFilters: input.headerFilters?.filter(({ field }) => visible.has(field)),
  };
}
