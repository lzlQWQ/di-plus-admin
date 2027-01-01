import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { Module } from '/@/components/business/design/modules';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';

export const pickSources = ['fabricpick', 'accessorypick', 'fabricissue', 'accessoryissue'] as const;
// 与 CooperationKind 保持同序。显示名称可调整，权限名和个人列设置 ID 不随顺序变化。
const definitions = {
  buy: [
    '成品外购单',
    '',
    'date supplierId dueDate employeeId contractId extraFee remark',
    'lineType styleId po color size quantity price lineRemark',
    'date supplierId dueDate lineType quantity styleId',
    TABLE_ID_CONST.BUSINESS.COOP_BUY,
  ],
  buyin: [
    '外购入库单',
    'buy',
    'date sourceId warehouseId customerId receiptImage remark',
    'lineType sourceLineId styleId skuId po color size binId quantity rollCount price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity styleId skuId',
    TABLE_ID_CONST.BUSINESS.COOP_BUYIN,
  ],
  buyreturn: [
    '外购退货单',
    'buyin',
    'date sourceId warehouseId remark',
    'lineType sourceLineId styleId po color size quantity price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity styleId',
    TABLE_ID_CONST.BUSINESS.COOP_BUYRETURN,
  ],
  process: [
    '外协加工单',
    '',
    'date factoryId dueDate productionId mpsId processId employeeId contractId extraFee remark',
    'lineType productionLineId styleId po color size materialId spec quantity price lineRemark',
    'date factoryId dueDate lineType quantity',
    TABLE_ID_CONST.BUSINESS.COOP_PROCESS,
  ],
  fabricpick: [
    '外协领面料单',
    'process',
    'date sourceId warehouseId remark',
    'lineType sourceLineId materialId spec stockId quantity price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity materialId stockId',
    TABLE_ID_CONST.BUSINESS.COOP_FABRICPICK,
  ],
  accessorypick: [
    '外协领辅料单',
    'process',
    'date sourceId warehouseId remark',
    'lineType sourceLineId materialId spec stockId quantity price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity materialId stockId',
    TABLE_ID_CONST.BUSINESS.COOP_ACCESSORYPICK,
  ],
  processin: [
    '外协入库单',
    'process',
    'date sourceId warehouseId customerId receiptImage remark',
    'lineType sourceLineId styleId skuId po color size binId quantity rollCount price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity styleId skuId',
    TABLE_ID_CONST.BUSINESS.COOP_PROCESSIN,
  ],
  processreturn: [
    '外协退货单',
    'processin',
    'date sourceId warehouseId remark',
    'lineType sourceLineId styleId po color size quantity price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity styleId',
    TABLE_ID_CONST.BUSINESS.COOP_PROCESSRETURN,
  ],
  settle: [
    '外协结算单',
    'processin',
    'date sourceId remark',
    'lineType sourceLineId styleId po color size quantity price lineRemark',
    'date sourceId lineType sourceLineId quantity styleId price',
    TABLE_ID_CONST.BUSINESS.COOP_SETTLE,
  ],
  material: [
    '物料加工单',
    '',
    'date factoryId dueDate productionId processId employeeId contractId extraFee remark',
    'lineType sourceBomId materialId spec quantity price lineRemark',
    'date factoryId dueDate lineType quantity materialId',
    TABLE_ID_CONST.BUSINESS.COOP_MATERIAL,
  ],
  fabricissue: [
    '加工领面料单',
    'material',
    'date sourceId warehouseId remark',
    'lineType sourceLineId materialId spec stockId quantity price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity materialId stockId',
    TABLE_ID_CONST.BUSINESS.COOP_FABRICISSUE,
  ],
  accessoryissue: [
    '加工领辅料单',
    'material',
    'date sourceId warehouseId remark',
    'lineType sourceLineId materialId spec stockId quantity price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity materialId stockId',
    TABLE_ID_CONST.BUSINESS.COOP_ACCESSORYISSUE,
  ],
  fabricin: [
    '加工面料入库单',
    'material',
    'date sourceId warehouseId remark',
    'lineType sourceLineId materialId spec binId quantity price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity materialId',
    TABLE_ID_CONST.BUSINESS.COOP_FABRICIN,
  ],
  accessoryin: [
    '加工辅料入库单',
    'material',
    'date sourceId warehouseId remark',
    'lineType sourceLineId materialId spec binId quantity price lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity materialId',
    TABLE_ID_CONST.BUSINESS.COOP_ACCESSORYIN,
  ],
  refund: [
    '外协退料单',
    pickSources,
    'date sourceId warehouseId remark',
    'lineType sourceLineId materialId spec quantity lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity materialId',
    TABLE_ID_CONST.BUSINESS.COOP_REFUND,
  ],
  consume: [
    '外协用料核销单',
    pickSources,
    'date sourceId warehouseId remark',
    'lineType sourceLineId materialId spec quantity lossQuantity lineRemark',
    'date sourceId warehouseId lineType sourceLineId quantity materialId',
    TABLE_ID_CONST.BUSINESS.COOP_CONSUME,
  ],
} as const;
export type Kind = keyof typeof definitions;
const kinds = Object.keys(definitions) as Kind[];
function config(kind: Kind) {
  const [title, source, headers, columns, required, tableId] = definitions[kind];
  return {
    title,
    source,
    sources: (typeof source === 'string' ? (source ? [source] : []) : source) as readonly Kind[],
    outside: source === pickSources,
    inbound: columns.includes('binId'),
    tableId,
    resource: ('cooperation' + kind[0].toUpperCase() + kind.slice(1)) as Module,
    permission: 'cooperation:' + kind + ':',
    headers: headers.split(' '),
    columns: columns.split(' '),
    required: required.split(' '),
    posting: !!source,
    bom: kind === 'process' || kind === 'material',
    pick: columns.includes('stockId'),
    materialType: kind.startsWith('fabric') ? 'fabric' : kind.startsWith('accessory') ? 'accessory' : '',
  };
}
export const configs = Object.fromEntries(kinds.map((kind) => [kind, config(kind)])) as Record<Kind, ReturnType<typeof config>>;
export const targets = (kind: Kind) => kinds.filter((target) => configs[target].sources.includes(kind));
export function sourceCaption(kind: Kind) {
  const { source } = configs[kind];
  if (typeof source !== 'string') return '领料单';
  return source ? configs[source].title : '生产订单';
}
export type Line = { id?: Id; rowExtensions?: Values; [key: string]: unknown };
/** 通知批量分单只发送原单号对应的真实主键及其版本，不发送浏览名称。 */
export interface NoticeBatchInput {
  id: Id;
  version: number;
  factoryId: Id;
  productions: { id: Id; version: number }[];
}
export type DocumentRow = Line & { version?: number; number?: string; status?: string; lines?: Line[]; extensions?: Values };
export type Option = { value: string; label: string; [key: string]: unknown };
export interface ApprovalRaw {
  sourceLineId: Id;
  kind: 'fabricissue' | 'accessoryissue';
  materialId: Id;
  materialLabel: string;
  spec?: string;
  quantity: string;
}
export interface ApprovalPlan {
  planFingerprint?: string;
  inKind?: 'fabricin' | 'accessoryin';
  raws: ApprovalRaw[];
  rawFromIn: boolean;
  approveIn: boolean;
  postIn: boolean;
  approveOut: boolean;
  postOut: boolean;
}
export interface ApprovalInput {
  planFingerprint?: string;
  noNeedIn?: true;
  inWarehouseId?: Id;
  rawPicks?: { sourceLineId: Id; warehouseId: Id; stockId: Id; quantity: string }[];
}
export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', POSTED: '已过账', VOID: '已作废' };
export const actions: Record<string, string> = { approve: '审核', unapprove: '反审核', post: '过账', reverse: '冲销', void: '作废', delete: '删除' };
export const captions: Record<string, string> = {
  number: '单据编号',
  status: '状态',
  date: '业务日期',
  dueDate: '交期',
  factoryId: '加工厂',
  supplierId: '供应商',
  processId: '外发工序',
  productionId: '生产订单',
  sourceBomId: '生产订单用料',
  mpsId: '生产制单',
  employeeId: '跟单员',
  contractId: '合同条款',
  sourceId: '来源单据',
  warehouseId: '仓库',
  extraFee: '其他费用（元）',
  totalQuantity: '总数量',
  totalAmount: '总金额（元）',
  remark: '备注',
  lines: '明细',
  sourceLineId: '来源明细',
  productionLineId: '生产明细',
  styleId: '款号',
  skuId: '品牌与子款规格',
  materialId: '面辅料',
  stockId: '库存批次',
  binId: '入库库位',
  lineType: '行类型',
  po: 'PO',
  color: '颜色',
  size: '尺码',
  spec: '规格',
  quantity: '数量',
  receiptImage: '入库凭图',
  rollCount: '实收匹数',
  customerId: '出库客户',
  financeApproved: '已财审',
  lossQuantity: '损耗数量',
  price: '单价（元）',
  amount: '金额（元）',
  available: '可用数量',
  lineRemark: '明细备注',
  createByName: '创建人',
  updateByName: '更新人',
  createTime: '创建时间',
  updateTime: '更新时间',
};
export const numeric = new Set(['extraFee', 'totalQuantity', 'totalAmount', 'quantity', 'rollCount', 'lossQuantity', 'price', 'amount', 'available']);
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
  return user.permissionsReady && user.hasPermission(configs[kind].permission + op);
}
export function canView(kind: Kind, key: string): boolean {
  const user = useUserStore();
  const meta = configs[kind];
  const field = (resource: string, ...keys: string[]) => keys.every((k) => user.canViewField(resource, k));
  const reference = (permission: string, resource: string, ...keys: string[]) =>
    user.hasPermission(permission + ':query') && field(resource, ...keys);
  if (!can(kind, 'query') || !field(meta.resource, key)) return false;
  if (key === 'customerId') return (kind === 'buyin' || kind === 'processin') && reference('stock:sale', 'stockSale', 'customerId') &&
    reference('customer:archive', 'customer', 'name');
  if (key === 'sampleOrderId') return kind === 'process' && reference('sample:order', 'sampleOrder', 'number', 'status');
  if (key === 'financeApproved') return kind === 'buyin' || kind === 'processin';
  if (meta.bom && (key === 'lines' || meta.columns.includes(key)) && !field(meta.resource, 'lineType')) return false;
  if ((meta.columns.includes(key) || ['amount', 'available', 'stockId'].includes(key)) && !field(meta.resource, 'lines')) return false;
  if (meta.outside && ['price', 'amount', 'totalAmount'].includes(key)) return false;
  // 不同领料入口可单独授权。必须在同一个入口内满足来源链要求，具体记录由服务端逐行复核。
  const origin = (...keys: string[]) => meta.sources.some((s) => keys.every((k) => canView(s, k)));
  // 转单快照沿单据链逐级复核。退货、结算即使能看入库单，也不能跨越原始单据的字段权限。
  if (meta.source && ['styleId', 'materialId', 'color', 'size', 'spec', 'po'].includes(key)) {
    if (!canView(kind, 'sourceLineId') || !origin('number', 'status', 'lineType', 'quantity', key)) return false;
  }
  switch (key) {
    case 'spec':
      return canView(kind, 'materialId');
    case 'po':
      return canView(kind, 'styleId');
    case 'totalQuantity':
      return canView(kind, 'quantity') && (kind !== 'consume' || canView(kind, 'lossQuantity'));
    case 'available':
      return canView(kind, 'quantity');
    case 'amount':
      return canView(kind, 'quantity') && canView(kind, 'price');
    case 'totalAmount':
      return canView(kind, 'amount') && (meta.posting || canView(kind, 'extraFee'));
    case 'supplierId':
      return reference('partner:supplier', 'partnerSupplier', 'name');
    case 'factoryId':
      return reference('partner:factory', 'partnerFactory', 'code', 'name');
    case 'warehouseId':
      return reference('basic:warehouse', 'basicWarehouse', 'code', 'name');
    case 'binId':
      return meta.inbound && canView(kind, 'warehouseId') && reference('basic:location', 'basicLocation', 'code', 'name');
    case 'processId':
      return reference('process:outsource', 'processOutsource', 'name');
    case 'employeeId':
      return reference('system:user', 'systemUser', 'realName');
    case 'contractId':
      return reference('basic:covenant', 'basicCovenant', 'name', 'covenantType');
    case 'skuId':
      return (kind === 'processin' || kind === 'buyin') && ['styleId', 'color', 'size'].every((field) => canView(kind, field)) &&
        reference('product:item', 'productItem', 'colors', 'sizes', 'skus') &&
        reference('product:barcode', 'productBarcode', 'itemId', 'itemColorId', 'itemSizeId');
    case 'styleId':
      return reference('product:item', 'productItem', 'code', 'name');
    case 'color':
    case 'size':
      return canView(kind, 'styleId') && field('productItem', key + 's');
    case 'materialId':
      return (
        (meta.materialType !== 'accessory' && reference('material:item', 'materialItem', 'code', 'name')) ||
        (meta.materialType !== 'fabric' && reference('material:accessory', 'materialAccessory', 'code', 'name'))
      );
    case 'mpsId':
      return kind === 'process' && canView(kind, 'productionId') && reference('mps:order', 'mpsOrder', 'number', 'status', 'productionId');
    case 'sourceBomId':
      return (
        kind === 'material' && canView(kind, 'productionId') && user.hasPermission('product:item:query') &&
        reference('order:materialplan', 'materialPlan', 'orderNo', 'lines') &&
        field('materialPlanLine', 'itemId', 'plannedQty', 'accessoryFlag', 'unitName', 'spec') &&
        field('productionOrder', 'lines', 'productionBom') &&
        field('productionOrderBom', 'materialId', 'accessoryFlag', 'quantity', 'lossRate', 'specName', 'unitName')
      );
    case 'productionId':
      return reference('order:productionorder', 'productionOrder', 'orderNo', 'status', 'adjustmentStatus');
    case 'productionLineId':
      return (
        canView(kind, 'productionId') &&
        field('productionOrder', 'lines') &&
        field('productionOrderLine', 'itemId', 'quantity', 'po', 'color', 'sizeName') &&
        canView(kind, 'styleId')
      );
    case 'sourceId':
      return origin('number', 'status');
    case 'sourceLineId':
      return canView(kind, 'sourceId') && origin('number', 'status', 'lineType', 'quantity');
    case 'stockId':
      return (
        user.hasPermission('supply:inbound:inventory') &&
        field('supplyInbound', 'warehouseId', 'materialId', 'batch') &&
        canView(kind, 'warehouseId') &&
        canView(kind, 'materialId') &&
        (!meta.outside || origin('number', 'status', 'lineType', 'quantity', 'stockId'))
      );
    default:
      return true;
  }
}
export function canUsePick(kind: Kind) {
  return (
    configs[kind].pick && ['number', 'status', 'quantity', 'lineType', 'materialId', 'warehouseId', 'stockId'].every((key) => canView(kind, key))
  );
}
export function canTransfer(kind: Kind, target: Kind, row?: DocumentRow) {
  const destination = configs[target];
  return (
    destination.sources.includes(kind) &&
    (!destination.outside || canUsePick(kind)) &&
    can(target, 'add') &&
    can(target, 'transfer') &&
    canView(target, 'status') &&
    ['lines', ...destination.required].every((k) => canView(target, k) && useUserStore().canEditField(destination.resource + 'Create', k)) &&
    (!row || (!!row.id && row.status === (configs[kind].posting ? 'POSTED' : 'APPROVED')))
  );
}
export function adjustmentPending(kind: Kind, row?: DocumentRow) {
  return configs[kind].bom && row?.adjustmentStatus === 'PENDING' && canView(kind, 'status') && canView(kind, 'adjustmentStatus');
}
export function allowed(kind: Kind, row: DocumentRow | undefined, op: string) {
  if (kind === 'buyin' || kind === 'processin') {
    if (op === 'approve' && row?.receiptImage && !can(kind, 'proofApprove')) return false;
    if (op === 'reverse' && row?.financeApproved === 'true') return false;
  }
  if (!row?.id || row.version == null || !canView(kind, 'status') || !can(kind, op)) return false;
  if (['delete', 'unapprove', 'void'].includes(op) && adjustmentPending(kind, row)) return false;
  if (kind === 'settle' && ['approve', 'post', 'reverse'].includes(op) && !canView(kind, 'totalAmount')) return false;
  switch (op) {
    case 'approve':
      return row.status === 'DRAFT';
    case 'unapprove':
      return row.status === 'APPROVED';
    case 'void':
      return row.status === 'DRAFT' || row.status === 'APPROVED';
    case 'delete':
      return row.status === 'DRAFT' || row.status === 'VOID';
    case 'post':
      return configs[kind].posting && row.status === 'APPROVED';
    case 'reverse':
      return configs[kind].posting && row.status === 'POSTED';
    default:
      return false;
  }
}

const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;
export function cooperationApi(kind: Kind) {
  return {
    page: (params: object) => response<{ list: DocumentRow[]; total: number }>(getRequest(`/admin/cooperation/${kind}/page`, params)),
    detail: (id: Id) => response<DocumentRow>(getRequest(`/admin/cooperation/${kind}/${id}`)),
    history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`/admin/cooperation/${kind}/${id}/history`)),
    options: (field: string, keyword?: string, parent?: Id, warehouseId?: Id, materialId?: Id, processId?: Id, editingId?: Id, mpsId?: Id) =>
      response<Option[]>(getRequest(`/admin/cooperation/${kind}/options/${field}`, { keyword, parent, warehouseId, materialId, processId, editingId, mpsId })),
    allocate: (drafts: DocumentRow[], config?: Parameters<typeof postRequest>[2], notice?: NoticeBatchInput) =>
      response<Id[]>(postRequest(`/admin/cooperation/${kind}/allocations`, notice ? { drafts, notice } : { drafts }, config)),
    save: (body: DocumentRow, config?: Parameters<typeof postRequest>[2]) =>
      response<string>(body.id ? putRequest(`/admin/cooperation/${kind}`, body, config) : postRequest(`/admin/cooperation/${kind}`, body, config)),
    approvalPlan: (id: Id) => response<ApprovalPlan>(getRequest(`/admin/cooperation/${kind}/${id}/approval-plan`)),
    transition: (op: string, { id, version }: DocumentRow, input?: ApprovalInput) =>
      response<string>(postRequest(`/admin/cooperation/${kind}/transitions/${op}`, { id, version, ...input })),
  };
}
