import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { Module } from '/@/components/business/design/modules';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';

// 与 StockKind 保持同序。显示名称可调整，权限名和个人列设置 ID 不随顺序变化。
const definitions = {
  toolin: [
    '工具入库单',
    'date warehouseId reason remark',
    'materialId binId color spec batch quantity price lineRemark',
    'unit amount',
    'date warehouseId materialId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_TOOLIN,
  ],
  toolout: [
    '工具出库单',
    'date warehouseId reason remark',
    'lotId quantity price lineRemark',
    'materialId binId color spec unit balance available amount',
    'date warehouseId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_TOOLOUT,
  ],
  tooltransfer: [
    '工具调拨单',
    'date warehouseId targetWarehouseId reason remark',
    'lotId targetBinId batch quantity lineRemark',
    'materialId binId color spec unit balance available',
    'date warehouseId targetWarehouseId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_TOOLTRANSFER,
  ],
  toolcount: [
    '工具盘点单',
    'date warehouseId reason remark',
    'lotId quantity lineRemark',
    'materialId binId color spec unit balance available bookQuantity difference',
    'date warehouseId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_TOOLCOUNT,
  ],
  consumein: [
    '易耗品入库单',
    'date warehouseId reason remark',
    'materialId binId color spec batch quantity price lineRemark',
    'unit amount',
    'date warehouseId materialId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_CONSUMEIN,
  ],
  consumeout: [
    '易耗品出库单',
    'date warehouseId reason remark',
    'lotId quantity price lineRemark',
    'materialId binId color spec unit balance available amount',
    'date warehouseId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_CONSUMEOUT,
  ],
  consumetransfer: [
    '易耗品调拨单',
    'date warehouseId targetWarehouseId reason remark',
    'lotId targetBinId batch quantity lineRemark',
    'materialId binId color spec unit balance available',
    'date warehouseId targetWarehouseId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_CONSUMETRANSFER,
  ],
  consumecount: [
    '易耗品盘点单',
    'date warehouseId reason remark',
    'lotId quantity lineRemark',
    'materialId binId color spec unit balance available bookQuantity difference',
    'date warehouseId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_CONSUMECOUNT,
  ],
  transfer: [
    '库存调拨单',
    'date warehouseId targetWarehouseId reason remark',
    'lotId targetBinId batch targetColor targetSpec colorSeries releaseTrack scanCode quantity lineRemark',
    'materialId styleId skuId binId mpsLineId po color size spec unit balance available',
    'date warehouseId targetWarehouseId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_TRANSFER,
  ],
  count: [
    '库存盘点单',
    'date warehouseId reason remark',
    'lotId quantity lineRemark',
    'materialId styleId skuId binId mpsLineId po color size spec unit balance available bookQuantity difference',
    'date warehouseId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_COUNT,
  ],
  adjust: [
    '库存调整单',
    'date warehouseId reason remark',
    'lotId quantity lineRemark',
    'materialId styleId skuId binId mpsLineId po color size spec unit balance available',
    'date warehouseId reason lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_ADJUST,
  ],
  otherin: [
    '其他入库单',
    'date warehouseId reason remark',
    'materialId styleId skuId binId po color size spec batch barcode quantity price lineRemark',
    'unit amount',
    'date warehouseId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_OTHERIN,
  ],
  otherout: [
    '其他出库单',
    'date warehouseId reason remark',
    'lotId quantity price lineRemark',
    'materialId styleId skuId binId mpsLineId po color size spec unit balance available amount',
    'date warehouseId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_OTHEROUT,
  ],
  sale: [
    '成品销售出库单',
    'date warehouseId customerId receiptImage reason remark',
    'sourceLineId lotId salesLineId quantity price lineRemark',
    'styleId skuId binId mpsLineId po color size unit balance available amount',
    'date warehouseId customerId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_SALE,
  ],
  frame: [
    '辅料唯一码与装框',
    'date warehouseId frameCode reason remark',
    'lotId barcode quantity lineRemark',
    'materialId binId color spec unit balance available',
    'date warehouseId lotId barcode quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_FRAME,
  ],
  roll: [
    '面料卷匹登记',
    'date warehouseId reason remark',
    'lotId barcode quantity lineRemark',
    'materialId binId color spec unit balance available',
    'date warehouseId lotId barcode quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_ROLL,
  ],
  safety: [
    '安全库存设置',
    'date warehouseId reason remark',
    'materialId styleId color spec quantity upperQuantity lineRemark',
    'unit materialBarcode',
    'date warehouseId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_SAFETY,
  ],
  selfin: [
    '成品入库单',
    'date warehouseId customerId receiptImage remark',
    'progressId dispatchId skuId binId batch quantity rollCount lineRemark',
    'styleId mpsLineId po color size unit available',
    'date warehouseId progressId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_SELFIN,
  ],
  factoryreject: [
    '成品次品退厂单',
    'date warehouseId factoryId reason remark',
    'lotId quantity price lineRemark',
    'styleId skuId binId mpsLineId po color size unit balance available amount',
    'date warehouseId factoryId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_FACTORYREJECT,
  ],
  allocate: [
    '配货单',
    'date warehouseId customerId reason remark',
    'lotId salesLineId quantity lineRemark',
    'styleId skuId binId mpsLineId po color size unit balance available',
    'date warehouseId customerId lotId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_ALLOCATE,
  ],
  salereturn: [
    '客户退货单',
    'date warehouseId customerId reason remark',
    'sourceLineId quantity lineRemark',
    'lotId styleId skuId binId mpsLineId po color size unit balance available price amount',
    'date warehouseId customerId sourceLineId quantity',
    TABLE_ID_CONST.BUSINESS.STOCK_SALERETURN,
  ],
} as const;
export type Kind = keyof typeof definitions;
export const saleResults = ['priceApproved', 'financeApproved', 'received'];
export const dispatchLabels = {
  ship: '批量转出',
  pack: '按箱转出',
  relocate: '跨仓调拨',
  priceReview: '审价',
  undoPriceReview: '撤销审价',
  financeReview: '财审',
  undoFinanceReview: '撤销财审',
  receive: '收货确认',
  undoReceive: '撤销收货确认',
};
export type DispatchAction = keyof typeof dispatchLabels;
export type DispatchInput = {
  documents: { id: Id; version: number }[];
  capacity?: number;
  combineAllocations?: boolean;
  targetWarehouseId?: Id;
  targetBinId?: Id;
};
const kinds = Object.keys(definitions) as Kind[];
const readonlyHeaders = ['number', 'status', 'totalQuantity', 'createByName', 'createTime', 'updateByName', 'updateTime'];
function config(kind: Kind) {
  const [title, headers, columns, derived, required, tableId] = definitions[kind];
  const writableColumns = columns.split(' ');
  return {
    title,
    derived: derived.split(' '),
    tableId,
    resource: ('stock' + kind[0].toUpperCase() + kind.slice(1)) as Module,
    permission: 'stock:' + kind + ':',
    headers: headers.split(' '),
    columns: writableColumns,
    required: required.split(' '),
    ledger: kind.startsWith('tool') ? 'stockTool' : kind.startsWith('consume') ? 'stockConsume' : undefined,
    stocktake: kind.endsWith('count'),
    warehouseTransfer: kind.endsWith('transfer'),
    posting: kind !== 'safety',
    pick: writableColumns.includes('lotId'),
    sourceKey: ['lotId', 'progressId', 'sourceLineId'].find((key) => writableColumns.includes(key)),
    finishedOnly: ['selfin', 'sale', 'allocate', 'factoryreject', 'salereturn'].includes(kind),
  };
}
export const configs = Object.fromEntries(kinds.map((kind) => [kind, config(kind)])) as Record<Kind, ReturnType<typeof config>>;
export type Line = { id?: Id; rowExtensions?: Values; [key: string]: unknown };
export type DocumentRow = Line & { version?: number; number?: string; status?: string; manualEditLocked?: boolean; manualDeleteLocked?: boolean; lines?: Line[]; extensions?: Values };
export type Option = { value: string; label: string; [key: string]: unknown };
export const states: Record<string, string> = { DRAFT: '草稿', SUBMITTED: '已提交', APPROVED: '已审核', POSTED: '已过账', CLOSED: '已关闭', VOID: '已作废' };
export const actions: Record<string, string> = {
  submit: '提交盘点',
  withdraw: '撤回盘点',
  approve: '审核',
  forceapprove: '强制审核',
  stopcode: '停用条码',
  startcode: '启用条码',
  unapprove: '反审核',
  post: '过账',
  close: '关闭余量',
  reopen: '恢复余量',
  reverse: '冲销',
  void: '作废',
  delete: '删除',
};
export const captions: Record<string, string> = {
  priceApproved: '已审价',
  financeApproved: '已财审',
  received: '已收货',
  number: '单据编号',
  status: '状态',
  date: '业务日期',
  warehouseId: '仓库',
  targetWarehouseId: '调入仓库',
  customerId: '客户',
  factoryId: '加工厂',
  sourceLineId: '来源单行',
  reason: '原因',
  totalQuantity: '总数量',
  totalAmount: '总金额（元）',
  remark: '备注',
  lines: '明细',
  lotId: '库存批次',
  progressId: '生产报工单号',
  binId: '货位',
  targetBinId: '调入货位',
  styleId: '款号',
  skuId: '品牌与子款规格',
  salesLineId: '销售订单行',
  materialId: '面辅料',
  batch: '新批号',
  frameCode: '辅料框码',
  barcode: '卷号',
  targetColor: '调入颜色',
  targetSpec: '调入规格',
  colorSeries: '调入色系',
  releaseTrack: '释放跟单',
  scanCode: '调拨来源码',
  barcodeState: '条码状态',
  materialBarcode: '物料规格条码',
  unit: '单位',
  upperQuantity: '库存上限',
  bookQuantity: '账面数量',
  difference: '盈亏数量',
  balance: '实存数量',
  mpsLineId: '制单号',
  po: 'PO',
  color: '颜色',
  size: '尺码',
  spec: '规格',
  quantity: '数量',
  receiptImage: '入库凭图',
  rollCount: '实收匹数',
  dispatchId: '签收交接单',
  price: '单价（元）',
  amount: '金额（元）',
  available: '可用数量',
  lineRemark: '明细备注',
  createByName: '创建人',
  updateByName: '更新人',
  createTime: '创建时间',
  updateTime: '更新时间',
};
export const numeric = new Set([
  'rollCount',
  'bookQuantity',
  'difference',
  'balance',
  'upperQuantity',
  'totalQuantity',
  'totalAmount',
  'quantity',
  'price',
  'amount',
  'available',
]);
export const labelKey = (key: string) => key.replace(/Id$/, 'Name');
export const isOption = (key: string) => key.endsWith('Id') || key === 'color' || key === 'size';
export function changes(row: Line, old: Line | undefined, keys: string[]) {
  const body: Line = {};
  for (const key of keys) {
    const value = row[key];
    const current = typeof value === 'string' ? value.trim() : value;
    if ((current ?? '') !== (old?.[key] ?? '')) body[key] = current === '' || current == null ? null : current;
  }
  return body;
}

export function can(kind: Kind, op: string) {
  const user = useUserStore();
  const prefix = configs[kind].permission;
  return user.permissionsReady && user.hasPermission(prefix + 'query') && (op === 'query' || user.hasPermission(prefix + op));
}

function reference(permission: string, resource: string, ...keys: string[]) {
  const user = useUserStore();
  return user.hasPermission(permission + ':query') && keys.every((key) => user.canViewField(resource, key));
}

// 报工入库只引用已有的生产行，不能用库存单本身的查看权补齐报工、排产和订单信息。
function canReadProgress() {
  const user = useUserStore();
  return (
    reference('supply:progress', 'supplyProgress', 'number', 'status', 'sourceId', 'quantity', 'rejected') &&
    reference('supply:schedule', 'supplySchedule', 'productionId', 'status', 'number') &&
    reference('order:productionorder', 'productionOrder', 'orderNo', 'lines', 'status') &&
    ['itemId', 'quantity'].every((field) => user.canViewField('productionOrderLine', field)) &&
    reference('product:item', 'productItem', 'code', 'name')
  );
}

function canReadFactorySource() {
  return (
    reference('cooperation:processin', 'cooperationProcessin', 'status', 'sourceId', 'warehouseId', 'lines', 'sourceLineId', 'styleId') &&
    reference('cooperation:process', 'cooperationProcess', 'number', 'status', 'factoryId', 'lines', 'styleId', 'lineType', 'quantity')
  );
}

function canReadSourceLine(kind: 'sale' | 'salereturn') {
  const source = configs[kind === 'sale' ? 'allocate' : 'sale'];
  return (
    canView(kind, 'customerId') &&
    canView(kind, 'warehouseId') &&
    useUserStore().canViewField(configs[kind].resource, 'lotId') &&
    hasSource(kind, true) &&
    reference(source.permission.slice(0, -1), source.resource, 'number', 'status', 'warehouseId', 'customerId', 'lines', 'styleId', 'lotId', 'quantity')
  );
}

// 混合商品列表按可授权的来源决定是否显示列。单元格再按当前商品校验，具体记录范围由服务端核准。
function hasSource(kind: Kind, finished: boolean, row?: Line, key?: string) {
  if (kind === 'count' && finished && !can(kind, 'finished')) return false;
  const user = useUserStore();
  const meta = configs[kind];
  if (meta.ledger) {
    if (finished || row?.materialType === 'fabric' || !reference('material:category', 'materialCategory', 'kindId')) return false;
    if (!reference('material:accessory', 'materialAccessory', 'code', 'name', 'categoryId')) return false;
    if (meta.pick) {
      const permission = meta.ledger === 'stockTool' ? 'stock:tool' : 'stock:consume';
      if (!reference(permission, meta.ledger, 'warehouseName', 'itemCode', 'itemName', 'batch')) return false;
      const sourceKey = key === 'bookQuantity' || key === 'difference' ? 'balance' : key === 'binId' ? 'binName' : key;
      if (sourceKey && !user.canViewField(meta.ledger, sourceKey)) return false;
    }
  }
  if (finished ? kind === 'roll' || kind === 'frame' || row?.materialId : meta.finishedOnly || row?.styleId) return false;
  if (!user.canViewField(meta.resource, finished ? 'styleId' : 'materialId')) return false;
  if (meta.pick || kind === 'salereturn') {
    const ledgerField = key === 'bookQuantity' || key === 'difference' ? 'balance' : finished && key === 'binId' ? 'binName' : key;
    if (ledgerField && !(kind === 'salereturn' && key === 'available') && !user.canViewField(finished ? 'stockFinished' : 'supplyInbound', ledgerField))
      return false;
    if (finished) {
      if (!reference('stock:finished', 'stockFinished', 'warehouseName', 'itemCode', 'itemName', 'batch')) return false;
    } else if (
      !user.hasPermission('supply:inbound:inventory') ||
      !['warehouseId', 'materialId', 'batch'].every((f) => user.canViewField('supplyInbound', f))
    ) {
      return false;
    }
  }
  if (finished) {
    if (key === 'spec') return false;
    if ((key === 'color' || key === 'size') && !user.canViewField('productItem', key + 's')) return false;
    return reference('product:item', 'productItem', 'code', 'name');
  }
  if (key === 'po' || key === 'size') return false;
  const source = key === 'color' ? 'colors' : key === 'spec' ? 'specifications' : key === 'unit' ? 'purchaseUnitId' : undefined;
  const fields = source ? ['code', 'name', source] : ['code', 'name'];
  return (
    (!meta.ledger && kind !== 'frame' && row?.materialType !== 'accessory' && (!['transfer', 'count'].includes(kind) || can(kind, 'fabric')) && reference('material:item', 'materialItem', ...fields)) ||
    (kind !== 'roll' && row?.materialType !== 'fabric' && (!['transfer', 'count'].includes(kind) || can(kind, 'accessory')) &&
      reference('material:accessory', 'materialAccessory', ...fields))
  );
}

const dimensions = new Set(['po', 'size', 'color', 'spec', 'unit', 'binId', 'balance', 'available', 'bookQuantity', 'difference']);
const sourceDimensions = new Set(['mpsLineId', 'skuId', 'po', 'size', 'color', 'unit', 'binId']);
export function canView(kind: Kind, key: string, row?: Line, sourceLine = !!row?.sourceLineId): boolean {
  const user = useUserStore();
  const meta = configs[kind];
  if (!can(kind, 'query') || !user.canViewField(meta.resource, key)) return false;
  if (kind === 'sale' && saleResults.includes(key)) return true;
  // 出货结算只在附属窗口展示，不加入库存原单的可写列或撤销状态标记。
  if (kind === 'sale' && ['settlementStatus', 'settlementNumber', 'settlementAmount'].includes(key)) {
    return can(kind, 'settlement') && canView(kind, 'customerId') && canView(kind, 'amount');
  }
  if (kind === 'selfin' && key === 'financeApproved') return true;
  if (key === 'barcodeState') return (kind === 'otherin' || kind === 'roll') && canView(kind, 'barcode');
  if (kind === 'transfer' && ['targetColor', 'targetSpec', 'colorSeries', 'releaseTrack', 'scanCode'].includes(key)) {
    if (!canView(kind, 'materialId', row) || !canView(kind, 'lotId', row)) return false;
    if (key === 'targetColor' || key === 'targetSpec') return canView(kind, key === 'targetColor' ? 'color' : 'spec', row);
  }
  const line = meta.columns.includes(key) || meta.derived.includes(key);
  if (line && !user.canViewField(meta.resource, 'lines')) return false;
  if (!line && key !== 'lines' && key !== 'totalAmount' && !meta.headers.includes(key) && !readonlyHeaders.includes(key)) return false;
  if (meta.pick && meta.derived.includes(key) && !canView(kind, 'lotId', row)) return false;
  if (kind === 'salereturn' && meta.derived.includes(key)) {
    if (!canView(kind, 'sourceLineId')) return false;
    if (key === 'price' && !user.canViewField('stockSale', 'price')) return false;
  }
  // 销售中直接选批次和承接配货可以并存，只对有来源的行复核上游维度。
  if (sourceDimensions.has(key) && (kind === 'salereturn' || (kind === 'sale' && sourceLine))) {
    if (!canView(kind, 'sourceLineId') || !user.canViewField(kind === 'sale' ? 'stockAllocate' : 'stockSale', key)) return false;
  }
  if (kind === 'selfin') {
    if (key === 'progressId') return user.canViewField(meta.resource, 'styleId') && canReadProgress();
    if (key === 'dispatchId') return reference('dispatch:job', 'dispatchJob', 'status', 'number') && canView(kind, 'progressId', row);
    if (meta.derived.includes(key) && !canView(kind, 'progressId', row)) return false;
    if (['po', 'color', 'size'].includes(key) && !user.canViewField('productionOrderLine', key === 'size' ? 'sizeName' : key)) return false;
  }
  if (dimensions.has(key) && !hasSource(kind, true, row, key) && !hasSource(kind, false, row, key)) return false;
  switch (key) {
    case 'totalQuantity':
    case 'balance':
    case 'available':
    case 'bookQuantity':
      return canView(kind, 'quantity');
    case 'difference':
      return canView(kind, 'bookQuantity', row);
    case 'amount':
      return canView(kind, 'quantity') && canView(kind, 'price');
    case 'totalAmount':
      return meta.derived.includes('amount') && canView(kind, 'amount');
    case 'warehouseId':
    case 'targetWarehouseId':
      return reference('basic:warehouse', 'basicWarehouse', 'code', 'name');
    case 'binId':
    case 'targetBinId':
      return canView(kind, key === 'binId' ? 'warehouseId' : 'targetWarehouseId') && reference('basic:location', 'basicLocation', 'code', 'name');
    case 'customerId':
      return reference('customer:archive', 'customer', 'name');
    case 'mpsLineId':
      return !row?.materialId && canView(kind, 'styleId', row) &&
        reference('mps:order', 'mpsOrder', 'number', 'productionId', 'lines', 'productionLineId', 'status') &&
        reference('order:productionorder', 'productionOrder', 'orderNo', 'status', 'adjustmentStatus', 'lines') &&
        user.canViewField('productionOrderLine', 'itemId') &&
        (kind === 'selfin'
          ? user.canViewField('supplySchedule', key) && user.canViewField('supplyProgress', key)
          : user.canViewField('stockFinished', 'mpsNo'));
    case 'factoryId':
      return reference('cooperation:process', 'cooperationProcess', 'factoryId') && reference('partner:factory', 'partnerFactory', 'code', 'name');
    case 'sourceLineId':
      return (kind === 'salereturn' || kind === 'sale') && canReadSourceLine(kind);
    case 'salesLineId':
      return (kind === 'allocate' || kind === 'sale') && !sourceLine && canView(kind, 'customerId') && canView(kind, 'skuId', row) &&
        reference('sales:order', 'salesOrder', 'status', 'number', 'customerId', 'lines', 'skuId', 'quantity', 'used', 'available');
    case 'skuId':
      return hasSource(kind, true, row, key) && ['styleId', 'color', 'size'].every((field) => canView(kind, field, row, sourceLine)) &&
        reference('product:item', 'productItem', 'colors', 'sizes', 'skus') &&
        reference('product:barcode', 'productBarcode', 'itemId', 'itemColorId', 'itemSizeId');
    case 'styleId':
      return hasSource(kind, true);
    case 'materialBarcode':
      return kind === 'safety' && !row?.styleId &&
        ['materialId', 'color', 'spec'].every((field) => canView(kind, field, row)) &&
        ((row?.materialType !== 'accessory' && reference('material:item', 'materialItem', 'code', 'name', 'barcodes', 'colors', 'specifications')) ||
          (row?.materialType !== 'fabric' && reference('material:accessory', 'materialAccessory', 'code', 'name', 'barcodes', 'colors', 'specifications')));
    case 'materialId':
      return hasSource(kind, false);
    case 'lotId':
      if (kind === 'factoryreject' && (!canView(kind, 'factoryId') || !canReadFactorySource())) return false;
      return canView(kind, 'warehouseId') && (hasSource(kind, true, row) || hasSource(kind, false, row));
    default:
      return true;
  }
}

// 可转量来自已过账来源行与后续占用，不依赖台账的实时可用库存。
export function canViewRemainder(kind: Kind) {
  return canView(kind, 'sourceLineId') && canView(kind, 'quantity') && useUserStore().canViewField(configs[kind].resource, 'available');
}
export function canUseSource(kind: Kind, document?: DocumentRow) {
  if (kind === 'selfin') return can(kind, 'transfer') && canView(kind, 'progressId');
  if (kind === 'factoryreject') return can(kind, 'transfer') && canView(kind, 'lotId');
  if (kind === 'salereturn') return can(kind, 'transfer') && canView(kind, 'sourceLineId');
  if (document?.lines?.some((line) => line.salesLineId) &&
    (!can(kind, 'transfer') || !canView(kind, 'salesLineId') || !useUserStore().hasPermission('sales:order:transfer'))) return false;
  if (kind === 'sale' && document?.lines?.some((line) => line.sourceLineId)) return can(kind, 'transfer') && canView(kind, 'sourceLineId');
  return true;
}
export function canWrite(kind: Kind, key: string, creating: boolean, row?: Line) {
  if (kind === 'factoryreject' && key === 'price' && !can(kind, 'price')) return false;
  if (kind === 'transfer') {
    if (['targetColor', 'targetSpec'].includes(key) && !can(kind, 'reclassify')) return false;
    if (key === 'colorSeries' && !can(kind, 'color')) return false;
    if (key === 'releaseTrack' && !can(kind, 'release')) return false;
    if (key === 'scanCode' && !can(kind, 'scan')) return false;
  }
  if (kind === 'frame' && key === 'frameCode' && !can(kind, 'pack') && (creating || !can(kind, 'unpack'))) return false;
  if (kind === 'otherin' && key === 'barcode' && (!can(kind, 'opening') || !canView(kind, 'batch'))) return false;
  const meta = configs[kind];
  if (!canUseSource(kind)) return false;
  if (key === 'salesLineId' && (!can(kind, 'transfer') || !useUserStore().hasPermission('sales:order:transfer'))) return false;
  if (kind === 'sale' && key === 'sourceLineId' && !can(kind, 'transfer')) return false;
  if (!(key === 'lines' || meta.headers.includes(key) || meta.columns.includes(key))) return false;
  if (!can(kind, creating ? 'add' : 'update') || !canView(kind, key, row)) return false;
  const resource = meta.resource + (creating ? 'Create' : '');
  const user = useUserStore();
  return user.canEditField(resource, key) && (!meta.columns.includes(key) || user.canEditField(resource, 'lines'));
}
export function allowed(kind: Kind, row: DocumentRow | undefined, op: string) {
  if (kind === 'sale' && ['reverse', 'void', 'unapprove', 'delete'].includes(op)
    && saleResults.some((key) => canView(kind, key) && row?.[key] === 'true')) return false;
  if ((kind === 'selfin' || kind === 'sale') && row?.receiptImage && (op === 'approve' || op === 'forceapprove')
    && (!canView(kind, 'receiptImage') || !can(kind, 'proofApprove'))) return false;
  if (kind === 'selfin' && op === 'reverse' && row?.financeApproved === 'true') return false;
  if (!row?.id || row.version == null || !canView(kind, 'status') || !can(kind, op)) return false;
  switch (op) {
    case 'forceapprove':
      if (row.status !== 'DRAFT' || row.manualEditLocked || !canView(kind, 'reason') || typeof row.reason !== 'string' || !row.reason.trim()) return false;
      if (kind === 'sale') return !row.receiptLinked;
      return kind === 'transfer' && (!row.lines || (row.lines.length > 0 && row.lines.every((line) => !!line.materialId)));
    case 'stopcode':
    case 'startcode':
      return (kind === 'otherin' || kind === 'roll') && row.status === 'POSTED' && canView(kind, 'barcodeState') &&
        useUserStore().canEditField(configs[kind].resource, 'barcodeState') && row.barcodeState === (op === 'stopcode' ? 'true' : 'false');
    case 'submit':
      return kind === 'count' && row.status === 'DRAFT';
    case 'withdraw':
      return kind === 'count' && row.status === 'SUBMITTED';
    case 'approve':
      return kind === 'count' ? row.status === 'SUBMITTED' || (row.status === 'DRAFT' && !row.submitRequired) : row.status === 'DRAFT';
    case 'unapprove':
      return row.status === 'APPROVED' && (kind === 'adjust' || kind === 'otherout' || !row.manualEditLocked);
    case 'void':
      return row.status === 'DRAFT' || row.status === 'APPROVED';
    case 'delete':
      if (kind === 'transfer' && row.manualDeleteLocked) return false;
      if ((kind === 'count' || kind === 'otherout') && row.manualEditLocked) return false;
      return !row.receiptLinked && !(kind === 'adjust' && row.manualEditLocked) && (row.status === 'DRAFT' || row.status === 'VOID');
    case 'post':
      return configs[kind].posting && row.status === 'APPROVED';
    case 'close':
      return kind === 'allocate' && row.status === 'POSTED';
    case 'reopen':
      return kind === 'allocate' && row.status === 'CLOSED';
    case 'reverse':
      if (kind === 'transfer' && !['warehouseId', 'targetWarehouseId', 'lines', 'lotId', 'quantity'].every((key) => canView(kind, key))) return false;
      return configs[kind].posting && row.status === 'POSTED';
    default:
      return false;
  }
}

const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;
export function dispatchStock(op: DispatchAction, input: DispatchInput) {
  if (op === 'ship') return response<Id[]>(postRequest('/admin/stock/allocate/shipments', input));
  if (op === 'pack') return response<Id[]>(postRequest('/admin/stock/allocate/packages', input));
  if (op === 'relocate') return response<Id[]>(postRequest('/admin/stock/allocate/transfers', input));
  return response<Id[]>(postRequest(`/admin/stock/sale/reviews/${op}`, input));
}

export function canReadFrame() {
  return can('frame', 'query') &&
    ['frameCode', 'warehouseId', 'status', 'lines', 'lotId', 'barcode', 'materialId'].every((key) => canView('frame', key));
}

// 按扫码顺序返回每个原码的批次组，清单不含实盘量且不写入库存。
export async function previewStockScans(kind: 'transfer' | 'otherout' | 'count', warehouseId: Id, codes: string[], frame: boolean) {
  const body = { warehouseId, codes };
  if (kind === 'otherout') {
    if (!frame) throw new Error('其他出库仅支持整框扫码');
    return (await response<Option[][]>(postRequest('/admin/stock/otherout/frame-previews', body))).data;
  }
  if (kind === 'transfer') {
    return (await response<Option[][]>(frame
      ? postRequest('/admin/stock/transfer/frame-previews', body)
      : postRequest('/admin/stock/transfer/scan-previews', body))).data;
  }
  return (await response<Option[][]>(frame
    ? postRequest('/admin/stock/count/frame-previews', body)
    : postRequest('/admin/stock/count/scan-previews', body))).data;
}

export const frameApi = {
  lots: (warehouseId: Id, frameCode: string) =>
    response<Option[]>(getRequest('/admin/stock/frame/lots', { warehouseId, frameCode })),
  pack: ({ id, version }: DocumentRow, frameCode: string) =>
    response<string>(putRequest('/admin/stock/frame/bindings', { id, version, frameCode })),
  unpack: ({ id, version }: DocumentRow) =>
    response<string>(putRequest('/admin/stock/frame/releases', { id, version })),
};

export type ReceiptKind = 'selfin' | 'buyin' | 'processin';
export type ReceiptAction = 'financeApprove' | 'financeReverse';

// 仅传目标主键和版本，禁止将列表缓存中的金额、附件或审计字段回写。
export function receiptRecords(rows: DocumentRow[], action: ReceiptAction) {
  const expected = action === 'financeApprove' ? 'false' : 'true';
  if (!rows.length || rows.length > 100 || new Set(rows.map((row) => row.id)).size !== rows.length) return [];
  if (rows.some((row) => !row.id || row.version == null || row.status !== 'POSTED' || row.financeApproved !== expected)) return [];
  return rows.map((row) => ({ id: row.id!, version: row.version! }));
}

export function reviewReceipt(kind: ReceiptKind, action: ReceiptAction, records: ReturnType<typeof receiptRecords>) {
  const approve = action === 'financeApprove';
  if (kind === 'selfin') {
    return approve
      ? response<Id[]>(postRequest('/admin/stock/selfin/reviews/financeApprove', { records }))
      : response<Id[]>(postRequest('/admin/stock/selfin/reviews/financeReverse', { records }));
  }
  if (kind === 'buyin') {
    return approve
      ? response<Id[]>(postRequest('/admin/cooperation/buyin/reviews/financeApprove', { records }))
      : response<Id[]>(postRequest('/admin/cooperation/buyin/reviews/financeReverse', { records }));
  }
  return approve
    ? response<Id[]>(postRequest('/admin/cooperation/processin/reviews/financeApprove', { records }))
    : response<Id[]>(postRequest('/admin/cooperation/processin/reviews/financeReverse', { records }));
}

export type ReverseImpact = {
  id: Id;
  version: number;
  statusAfter: 'APPROVED' | 'VOID';
  lineCount: number;
  followUp: 'VOID_TO_RELEASE' | 'VOID_BEFORE_REALLOT' | 'VOID_BEFORE_REOPEN' | 'DEMAND_RESTORED';
};

/** 只读确认绑定原单版本，无权或原单变化时不继续提交。 */
export function queryReverseImpact(id: Id, version: number) {
  return response<ReverseImpact>(getRequest(`/admin/stock/transfer/${id}/reverse-impact`, { version }));
}

/** 合并办理只提交选中单据和原版本，仓库及批次由服务端从原单重读。 */
export function transitionTransfers(op: string, rows: DocumentRow[]) {
  const documents = rows.map(({ id, version }) => ({ id, version }));
  return response<Id[]>(postRequest(`/admin/stock/transfer/batch-transitions/${op}`, { documents }));
}

export function stockApi(kind: Kind) {
  return {
    page: (params: object) => response<{ list: DocumentRow[]; total: number }>(getRequest(`/admin/stock/${kind}/page`, params)),
    detail: (id: Id, print = false) =>
      response<DocumentRow>(print ? getRequest(`/admin/stock/${kind}/${id}`, { print: true }) : getRequest(`/admin/stock/${kind}/${id}`)),
    history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`/admin/stock/${kind}/${id}/history`)),
    options: (field: string, keyword?: string, parent?: Id, warehouseId?: Id, documentId?: Id,
      filter?: { barcode: string } | { materialCode: string } | { transferSide: 'IN' | 'OUT' } | { sourceDocumentIds: string } | { skuId: string }) =>
      response<Option[]>(getRequest(`/admin/stock/${kind}/options/${field}`, { keyword, parent, warehouseId, documentId, ...filter })),
    save: (body: DocumentRow, config?: Parameters<typeof postRequest>[2]) =>
      response<string>(body.id ? putRequest(`/admin/stock/${kind}`, body, config) : postRequest(`/admin/stock/${kind}`, body, config)),
    transition: (op: string, { id, version }: DocumentRow) =>
      response<string>(postRequest(`/admin/stock/${kind}/transitions/${op}`, { id, version })),
  };
}
