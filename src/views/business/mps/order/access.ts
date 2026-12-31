import Decimal from 'decimal.js';
import { computed, inject } from 'vue';
import { routerKey } from 'vue-router';
import { useAccess } from '/@/components/business/notice/access';
import { access as trackAccess, trackPath } from '/@/api/business/track/track-model';
import { costAccess } from '/@/api/business/cost/cost-model';
import { finishedAccess, path as finishedPath } from '/@/api/business/quality/finished/finished-model';
import type { Kind } from '/@/api/business/notice/notice-model';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';
import type { Action, MpsOrder, Line, Snapshot } from '/@/api/business/mps/order/order-model';
import type { PrintPreviewVO } from '/@/api/business/print/print-model';

export const meta = {
  resource: 'mpsOrder',
  title: '生产制单',
  permission: 'mps:order:',
  tableId: TABLE_ID_CONST.BUSINESS.MPS_ORDER,
  headers: ['productionId', 'date', 'dueDate', 'remark'],
  required: ['productionId', 'date', 'dueDate', 'lines', 'productionLineId', 'quantity'],
} as const;
export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', CLOSED: '已结案', VOID: '已作废' };
export const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'success', CLOSED: 'blue', VOID: 'default' };
export const actions: Record<Action, string> = {
  approve: '审核', unapprove: '反审核', allowCut: '允许开裁', cancelCut: '取消开裁', close: '结案', reopen: '撤销结案', void: '作废', delete: '删除',
};
export const fromStatus: Record<Action, string> = {
  approve: 'DRAFT',
  unapprove: 'APPROVED',
  allowCut: 'APPROVED',
  cancelCut: 'APPROVED',
  close: 'APPROVED',
  reopen: 'CLOSED',
  void: 'DRAFT',
  delete: 'DRAFT',
};
export const operations = Object.keys(actions) as Action[];
export const titles: Record<string, string> = {
  packs: '包装',
  packName: '包装名称',
  pieces: '装箱件数',
  boxLength: '箱长',
  boxWidth: '箱宽',
  boxHeight: '箱高',
  boxWeight: '箱重',
  number: '制单号',
  status: '状态',
  cutAllowedFlag: '允许开裁',
  productionId: '生产订单',
  date: '开单日期',
  dueDate: '交货日期',
  remark: '制单备注',
  totalQuantity: '制单数量',
  productionRemark: '生产说明',
  packingRemark: '包装说明',
  lines: '制单明细',
  productionLineId: '生产订单行',
  itemCode: '款号',
  itemName: '款名',
  po: 'PO',
  color: '颜色',
  sizeName: '尺码',
  orderQuantity: '订单数',
  used: '其他制单占用',
  available: '可下达',
  quantity: '本次下达',
  lineRemark: '明细备注',
  steps: '制单工序',
  operationId: '工序名称',
  operationCode: '工序编码',
  workHours: '工时',
  price: '工价',
  stepRemark: '工序备注',
  materials: '用料',
  materialCode: '物料编码',
  materialName: '物料名称',
  specName: '规格',
  unitName: '单位',
  usageName: '用途',
  colorNumber: '色号',
  styleColor: '款色',
  styleSize: '款码',
  singleQty: '单耗',
  lossRate: '损耗率',
  requiredQty: '需求量',
  measurements: '分码尺寸',
  position: '部位',
  method: '量法',
  sizeCode: '尺码',
  value: '尺寸',
  tolerance: '公差',
  crafts: '工艺要求',
  instruction: '工艺说明',
  routes: '工艺路线',
  patternCode: '路线编码',
  patternName: '路线名称',
  craftRemark: '工艺备注',
  routePrice: '路线工价',
  createTime: '创建时间',
  updateTime: '更新时间',
  extensions: '动态字段',
};
export const auditKeys = ['createTime', 'updateTime'] as const;
export function auditTime(value?: string | null) {
  return value?.replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 ') || '—';
}
export const lineColumns = ['itemCode', 'po', 'color', 'sizeName', 'available', 'quantity', 'orderQuantity', 'used', 'itemName', 'lineRemark'];
export const stepColumns = ['operationCode', 'operationId', 'workHours', 'price', 'stepRemark'];
export const snapshots: Record<Snapshot, string[]> = {
  packs: ['packName', 'pieces', 'boxLength', 'boxWidth', 'boxHeight', 'boxWeight'],
  materials: [
    'materialCode',
    'materialName',
    'specName',
    'unitName',
    'usageName',
    'colorNumber',
    'styleColor',
    'styleSize',
    'po',
    'singleQty',
    'lossRate',
    'requiredQty',
  ],
  measurements: ['position', 'method', 'sizeCode', 'value', 'tolerance'],
  crafts: ['position', 'instruction'],
  routes: ['patternCode', 'patternName', 'craftRemark', 'routePrice'],
};
export const groups = Object.keys(snapshots) as Snapshot[];
export const numeric = new Set([
  'totalQuantity',
  'quantity',
  'workHours',
  'price',
  'orderQuantity',
  'used',
  'available',
  'singleQty',
  'lossRate',
  'requiredQty',
  'routePrice',
  'pieces',
  'boxLength',
  'boxWidth',
  'boxHeight',
  'boxWeight',
]);
export const labelKey = (key: string) => (key === 'productionId' ? 'productionNo' : key === 'operationId' ? 'operationName' : key);
export const mandatory = (key: string) => meta.required.some((field) => field === key);
const lineKeys = ['productionLineId', 'quantity', 'lineRemark'];
const stepKeys = ['operationId', 'price', 'stepRemark'];
const operationKeys: Record<string, string> = { operationId: 'name', operationCode: 'code', price: 'price', workHours: 'workHours' };
const sourceKeys: Record<string, string> = {
  itemCode: 'itemCode',
  itemName: 'itemName',
  po: 'po',
  color: 'color',
  sizeName: 'sizeName',
  quantity: 'quantity',
  orderQuantity: 'quantity',
};

export function useMpsAccess() {
  const user = useUserStore();
  const can = (op: string) =>
    user.permissionsReady && user.hasPermission(meta.permission + 'query') && (op === 'query' || user.hasPermission(meta.permission + op));
  const order = (key: string) => user.hasPermission('order:productionorder:query') && user.canViewField('productionOrder', key);
  const view = (key: string): boolean => {
    if (!can('query') || !user.canViewField(meta.resource, key)) return false;
    if (key === 'productionId') return ['orderNo', 'status', 'adjustmentStatus'].every(order);
    if (key === 'lines')
      return (
        view('productionId') &&
        order('lines') &&
        user.canViewField('productionOrderLine', 'itemId') &&
        user.hasPermission('product:item:query') &&
        user.canViewField('productItem', 'code')
      );
    if (key === 'steps')
      return (
        user.hasPermission('process:operation:query') &&
        ['name', 'status', 'checkState'].every((field) => user.canViewField('processOperation', field))
      );
    if (key === 'productionRemark' || key === 'packingRemark') return order(key);
    if (key === 'materials')
      return view('lines') && order('productionBom') && ['materialId', 'itemId'].every((field) => user.canViewField('productionOrderBom', field));
    if (key === 'measurements') return view('lines') && order(key) && user.canViewField('productionOrderMeasurement', 'itemId');
    if (key === 'crafts') return view('lines') && user.canViewField('productItem', 'crafts');
    if (key === 'routes') return view('lines') && user.hasPermission('product:route:query') && user.canViewField('productItemRoute', 'checkState');
    if (key === 'packs')
      return view('lines') && user.hasPermission('product:item:techQuery') && user.canViewField('productItemTechBox', 'approvedFlag');
    if (key === 'productionLineId' || lineColumns.includes(key)) {
      if (!view('lines')) return false;
      if (sourceKeys[key] && !user.canViewField('productionOrderLine', sourceKeys[key])) return false;
      if (key === 'used') return view('quantity') && view('orderQuantity');
      if (key === 'available') return view('used');
      if (key === 'itemName') return user.canViewField('productItem', 'name');
      if (key === 'sizeName' || key === 'color') return user.canViewField('productItem', key === 'sizeName' ? 'sizes' : 'colors');
    }
    if (stepColumns.includes(key)) {
      if (!view('steps')) return false;
      if (operationKeys[key]) return user.hasPermission('process:operation:query') && user.canViewField('processOperation', operationKeys[key]);
    }
    if (key === 'totalQuantity') return view('quantity');
    return true;
  };
  function write(key: string, creating: boolean) {
    if (!view(key) || !can(creating ? 'add' : 'update')) return false;
    const resource = meta.resource + (creating ? 'Create' : '');
    const allowed = (name: string) => user.canEditField(resource, name);
    if (lineKeys.includes(key)) return allowed('lines') && allowed(key);
    if (stepKeys.includes(key)) return allowed('steps') && allowed(key);
    return (key === 'lines' || key === 'steps' || meta.headers.some((k) => k === key)) && allowed(key);
  }
  const snapshotView = (group: Snapshot, key: string): boolean => {
    if (!view(group) || !view(key)) return false;
    switch (group) {
      case 'materials':
        if (key === 'requiredQty')
          return view('quantity') && ['singleQty', 'lossRate', 'styleColor', 'styleSize', 'po'].every((field) => snapshotView('materials', field));
        if ((key === 'styleColor' && !view('color')) || (key === 'styleSize' && !view('sizeName'))) return false;
        return user.canViewField('productionOrderBom', key === 'singleQty' ? 'quantity' : key);
      case 'measurements':
        return user.canViewField('productionOrderMeasurement', key);
      case 'routes':
        return user.canViewField('productItemRoute', key === 'routePrice' ? 'price' : key);
      case 'packs':
        return user.canViewField('productItemTechBox', key === 'packName' ? 'name' : key);
      default:
        return true;
    }
  };
  const hasSource = () => view('lines');
  const transfer = () =>
    can('add') &&
    can('transfer') &&
    user.hasPermission('order:productionorder:transfer') &&
    hasSource() &&
    view('available') &&
    view('status') &&
    view('productionLineId');
  const missing = () => meta.required.filter((key) => !write(key, true));
  const batchIssue = () => transfer() && can('batch') && !missing().length && order('deliveryDate');
  const colorIssue = () =>
    batchIssue() && can('color') && ['itemCode', 'color', 'itemId'].every(view) && user.canViewField('productionOrderLine', 'colorCode');
  const importDocument = () =>
    transfer() && can('importDocument') && !missing().length && ['itemCode', 'po', 'color', 'sizeName'].every(view);
  const reverseOrder = () =>
    transfer() && can('reverseOrder') && can('approve') && view('status') && !missing().length &&
    ['order:productionorder:add', 'order:productionorder:approve', 'customer:archive:query'].every((key) => user.hasPermission(key)) &&
    ['name', 'status'].every((key) => user.canViewField('customer', key)) &&
    user.canViewField('productItem', 'name') &&
    ['itemCode', 'itemName'].some((key) => user.canViewField('productionOrderLine', key)) &&
    ['externalNo', 'partyId', 'orderDate', 'deliveryDate', 'lines'].every((key) => order(key) && user.canEditField('productionOrderCreate', key)) &&
    ['itemId', 'quantity'].every((key) => user.canViewField('productionOrderLine', key) && user.canEditField('productionOrderLineCreate', key));
  const splitSuit = () =>
    transfer() &&
    can('suit') &&
    !missing().length &&
    ['itemId', 'itemCode', 'itemName', 'color', 'sizeName'].every(view) &&
    order('deliveryDate') &&
    order('brandId') &&
    user.canViewField('productionOrderLine', 'colorCode') &&
    ['parts', 'mappings', 'skus', 'setFlag'].every((k) => user.canViewField('productItem', k)) &&
    user.canViewField('productSku', 'disabledFlag');
  const authorized = (op: Action) => {
    if (!can(op) || !view('status') || !hasSource()) return false;
    if (op === 'approve') return view('quantity') && view('productionLineId');
    if (op === 'allowCut') return view('cutAllowedFlag') && view('totalQuantity');
    if (op === 'cancelCut') return view('cutAllowedFlag');
    return true;
  };
  const allowed = (record: MpsOrder | undefined, op: Action) => {
    if (!record?.id || record.version == null || record.status !== fromStatus[op] || !record.productionId || !authorized(op)) return false;
    if (op === 'allowCut') {
      // 合计件数可能超过单行上限，按原始十进制字符串判断，缺失或零不能放行。
      const quantity = record.totalQuantity;
      return record.cutAllowanceRequired === true && record.cutAllowedFlag === false &&
        typeof quantity === 'string' && /^\d{1,16}(?:\.0{1,8})?$/.test(quantity) && new Units(quantity).gte(1);
    }
    // 停用开关后必须仍能撤回原许可。反审核不得隐式代替撤回。
    if (op === 'cancelCut') return record.cutAllowedFlag === true;
    return op !== 'unapprove' || !view('cutAllowedFlag') || record.cutAllowedFlag !== true;
  };
  const canPickExecution = () => ['number', 'status', 'productionId', 'productionLineId', 'quantity'].every(view);
  return { can, view, write, order, transfer, splitSuit, batchIssue, colorIssue, importDocument, reverseOrder, missing, authorized, allowed, hasSource, snapshotView, canPickExecution };
}
const Units = Decimal.clone({ precision: 48 });
// 与下达服务共用款、色号、色名三个分组维度。旧来源接口未返回色号时仍整组提交同名色。
export function colorChoices(lines: Line[]) {
  const options = new Map<string, {
    key: string; itemCode: string; color: string; colorCode?: string; ids: string[]; quantity?: string; occupied: boolean;
  }>();
  for (const line of lines) {
    if (!line.itemId || !line.itemCode || !line.color || !line.productionLineId || line.used == null) continue;
    const key = JSON.stringify([line.itemId, line.colorCode ?? '', line.color]);
    const group = options.get(key) ?? {
      key, itemCode: line.itemCode, color: line.color, colorCode: line.colorCode, ids: [] as string[], quantity: '0', occupied: false,
    };
    const quantity = line.orderQuantity ?? line.available;
    group.quantity = group.quantity != null && !numberIssue(quantity) ? new Units(group.quantity).plus(quantity!).toFixed() : undefined;
    group.ids.push(line.productionLineId);
    group.occupied ||= !new Units(line.used).isZero();
    options.set(key, group);
  }
  return [...options.values()];
}
// 分码尺寸的预览只取授权尺寸表的当前页，保持明细表筛选和排序，不拼接页面草稿值。
export function measurementPage(data: PrintPreviewVO, count: number, indices: number[]): PrintPreviewVO | undefined {
  if (data.documents.length !== 1 || !indices.length || new Set(indices).size !== indices.length) return;
  const document = data.documents[0];
  const groups = document.sections.filter((section) => section.title === '尺寸表');
  if (groups.length !== 1 || groups[0].rows.length !== count || indices.some((index) => !Number.isInteger(index) || index < 0 || index >= count)) return;
  const section = groups[0];
  const rows = indices.map((index) => section.rows[index]);
  if (!rows.some((row) => row.some((cell) => cell.trim()))) return;
  return { title: data.title + ' · 分码尺寸', documents: [{ fields: document.fields, sections: [{ ...section, rows }] }] };
}
// 只带主键跳转。目标页面重新核验权限、来源范围与实时数据。
type Destination = Kind | 'track' | 'cost' | 'inspect' | 'inspections';
export function useMpsLinks() {
  const router = inject(routerKey, null);
  const user = useUserStore();
  const track = trackAccess(user);
  const cost = costAccess(user);
  const finished = finishedAccess(user);
  const { view, snapshotView, canPickExecution } = useMpsAccess();
  const resources = { fabric: useAccess('fabric'), accessory: useAccess('accessory') };
  const options: { kind: Kind; label: string }[] = [
    { kind: 'fabric', label: '面料领料通知' },
    { kind: 'accessory', label: '辅料领料通知' },
  ];
  const links = computed(() => {
    const result: { kind: Destination; label: string }[] = [];
    if (!router || !['status', 'productionId'].every(view)) return result;
    if (view('number') && view('productionLineId') && snapshotView('materials', 'requiredQty')) {
      result.push(
        ...options.filter(({ kind }) => {
          const access = resources[kind];
          return access.can('add') && !access.missing().length && access.mayUseDemand('plan') && access.write('mpsId', true);
        })
      );
    }
    if (canPickExecution() && finished.sourceVisible()) {
      if (finished.can('add') && finished.mayPreview() && !finished.missing('add').length) result.push({ kind: 'inspect', label: '新增成品检验' });
      result.push({ kind: 'inspections', label: '成品检验记录' });
    }
    if (track.view('orderNo')) result.push({ kind: 'track', label: '订单进度' });
    if (view('totalQuantity') && cost.view('number')) {
      result.push({ kind: 'cost', label: '制单成本' });
    }
    return result;
  });
  const canFollow = (record?: MpsOrder, kind?: Destination) =>
    !!record?.id &&
    !!record.productionId &&
    (record.status === 'APPROVED' || (record.status === 'CLOSED' && (!kind || ['cost', 'track', 'inspections'].includes(kind))));
  function follow(kind: Destination, record?: MpsOrder) {
    if (!record || !canFollow(record, kind) || !links.value.some((option) => option.kind === kind)) return;
    if (kind === 'track') void router?.push({ path: trackPath, query: { orderId: record.productionId } });
    else if (kind === 'inspect' || kind === 'inspections')
      void router?.push({ path: finishedPath, query: { mpsId: record.id, productionId: record.productionId, create: kind === 'inspect' ? '1' : undefined } });
    else if (kind === 'cost') void router?.push({ path: '/business/cost/list', query: { mpsId: record.id } });
    else void router?.push({ path: '/business/notice/' + kind + '/list', query: { mps: record.id, production: record.productionId } });
  }
  return { links, canFollow, follow };
}
export function numberIssue(text?: string | null, limit?: string, price = false) {
  if (!text && price) return;
  if (!text || !/^\d{1,12}(?:\.\d{1,8})?$/.test(text)) return '请填非负数，最多 12 位整数、8 位小数';
  if (!price && (!new Units(text).isInteger() || new Units(text).isZero())) return '下达数量须为正整数';
  if (limit != null && new Units(text).gt(limit)) return '超过可下达数量 ' + displayDecimal(limit);
}
export function total(lines: Line[]) {
  if (!lines.length || lines.some((x) => numberIssue(x.quantity))) return;
  return lines.reduce((sum, x) => sum.plus(x.quantity!), new Units(0)).toFixed();
}
export function changes(row: object, previous: object | undefined, keys: string[]) {
  const result: Record<string, string | null> = {};
  for (const key of keys) {
    const value = (obj?: object) => {
      const raw = obj && Reflect.get(obj, key);
      if (raw == null || raw === '') return null;
      return numeric.has(key) ? displayDecimal(raw) : raw.trim() || null;
    };
    if (value(row) !== value(previous)) result[key] = value(row) ?? '';
  }
  return result;
}
export function checkSelection(current: Line[], selected: Line[]) {
  const lines = [...current, ...selected];
  const ids = new Set(lines.map((x) => x.productionLineId));
  if (!selected.length) return '请勾选生产行';
  if (ids.size !== lines.length || ids.has(undefined)) return '来源行重复或不可访问，请重新选择';
  if (new Set(lines.map((x) => x.itemId)).size > 1) return '同一制单只能选一个款号，请按款分批下达';
  if (selected.some((x) => x.available != null && new Units(x.available).lte(0))) return '所选生产行已无可下达余量';
}
