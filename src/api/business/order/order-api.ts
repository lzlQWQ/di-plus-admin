import { canQueryItem } from '/@/api/business/product/item/item-stage';
import type { SampleSections } from './sample-transfer';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { getDownload, getRequest, postRequest, putRequest, deleteRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';

export type ProductionTarget = 'quote' | 'order' | 'cooperation' | 'Schedule' | 'Outsource' | 'Extra';
export type SampleOrigin = { sampleOrderId: Id; sampleOrderVersion: number; sampleSections?: SampleSections };

export function canTransferSample(user: {
  hasPermission: (permission: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}) {
  const writable = (resource: string, key: string) => user.canViewField(resource, key) && user.canEditField(resource + 'Create', key);
  return canQueryItem(user) && ['sample:order:transferProduction', 'sample:order:query', 'order:productionorder:query', 'order:productionorder:add',
    'customer:archive:query'].every((p) => user.hasPermission(p)) &&
    ['status', 'styleId', 'customerId', 'lines', 'color', 'size', 'quantity'].every((k) => user.canViewField('sampleOrder', k)) &&
    ['code', 'name', 'colors', 'sizes'].every((k) => user.canViewField('productItem', k)) && user.canViewField('customer', 'name') &&
    ['lines', 'partyId'].every((key) => writable('productionOrder', key)) &&
    ['itemId', 'color', 'sizeName', 'quantity'].every((key) => writable('productionOrderLine', key));
}

export function transferSampleOrder(origin: SampleOrigin, order: object, config?: { params: { pageActions: string } }) {
  const { sampleOrderId, sampleOrderVersion, sampleSections } = origin;
  return postRequest('/admin/order/production-order/sample-transfers', order, {
    params: { ...config?.params, sampleOrderId, sampleOrderVersion, ...(sampleSections ? { sampleSections } : {}) },
  });
}
export const previewProductionTransfer = (id: Id, version: number, target: ProductionTarget) =>
  getRequest(`/admin/order/production-order/${id}/transfer-preview`, { version, target }) as unknown as Promise<ResponseModel<Order>>;

export const fetchOrderSheets = (itemId: string, childItemId?: Id) =>
  getRequest('/admin/order/production-order/snapshots', { itemId, childItemId }) as unknown as Promise<
    ResponseModel<Pick<Order, 'productionBom' | 'measurements'>>
  >;
export interface Line {
  cuttingPlanId?: Id;
  cuttingPlanVersion?: number;
  cuttingPlanNo?: string;
  suggestedSupplierId?: Id;
  suggestedSupplierName?: string;
  processingLineId?: Id;
  processingNo?: string;
  requisitionLineId?: Id;
  requisitionNo?: string;
  purchasedQuantity?: string;
  requisitionClosed?: boolean;
  receivedQty?: string;
  transitQty?: string;
  qualifiedQty?: string;
  stockInQty?: string;
  rejectedReturnQty?: string;
  returnedQty?: string;
  scheduledQty?: string;
  finishedQty?: string;
  outsourcedQty?: string;
  acceptedQty?: string;
  demandShares?: Record<string, string>;
  orderColorCode?: string;
  orderColor?: string;
  orderSize?: string;
  orderQty?: string;
  singleQty?: string;
  plannedQty?: string;
  usageUnit?: string;
  lineSeason?: string;
  lineWave?: string;
  supplierColor?: string;
  purpose?: string;
  minQty?: string;
  priceType?: string;
  mateSource?: string;
  sourceOrderId?: Id;
  sourceOrderVersion?: number;
  sourceLineIds?: Id[];
  sourceBomId?: Id;
  requestedPo?: string;
  requestedQuantity?: string;
  po?: string;
  customerColorCode?: string;
  customerColor?: string;
  colorNameEn?: string;
  colorCode?: string;
  countryName?: string;
  loadPort?: string;
  arrivalPort?: string;
  transportName?: string;
  originalDueDate?: string;
  factoryDueDate?: string;
  channel?: string;
  mainMark?: string;
  sideMark?: string;
  costPrice?: string;
  processingPrice?: string;
  customsPrice?: string;
  ratio?: string;
  ratioQty?: number;
  supplierColorCode?: string;
  supplierItemCode?: string;
  batchNo?: string;
  weight?: string;
  width?: string;
  lossRate?: string;
  overRate?: string;
  supplierUnit?: string;
  unitRate?: string;
  supplierQty?: string;
  supplierPrice?: string;
  plannedDueDate?: string;
  part?: string;
  paperWeight?: string;
  tareWeight?: string;
  rollWeight?: string;
  metersPerKg?: string;
  netPrice?: string;
  productionNo?: string;
  styleCode?: string;
  id?: Id;
  itemId?: Id;
  spec?: string;
  color?: string;
  sizeName?: string;
  skuId?: Id;
  skuVersion?: number;
  skuBarcode?: string;
  // 真实转产行关联的当前已审销售条码，仅回显。
  salesSkuBarcode?: string;
  skuRecorded?: boolean;
  unitName?: string;
  quantity?: string;
  price?: string;
  rolls?: number;
  dueDate?: string;
  note?: string;
  itemCode?: string;
  itemName?: string;
  amount?: string;
}
export interface SettlementRow {
  id?: Id;
  period?: string;
  percentage?: string;
  payDate?: string;
  amount?: string;
  remark?: string;
  name?: string;
  quantity?: string;
  price?: string;
}
/** 生产订单按交期试算预览提交的人工节点差异项。 */
export interface ProductionMilestoneChangeDTO {
  id?: Id;
  nodeId?: Id | null;
  nodeName?: string | null;
  plannedDate?: string | null;
  actualDate?: string | null;
  remark?: string | null;
}

/** 生产订单按交期排节点试算预览请求参数（POST /admin/order/production-order/milestone-preview）。 */
export interface ProductionMilestonePreviewDTO {
  orderId?: Id | null;
  version?: number | null;
  periodId: Id;
  orderDate?: string | null;
  plannedOfflineDate?: string | null;
  exFactoryDate?: string | null;
  deliveryDate?: string | null;
  cycleDays?: number | null;
  milestoneChanges?: ProductionMilestoneChangeDTO[];
  removedMilestoneIds?: Id[];
}

/** 生产订单按交期排节点试算预览单行结果。 */
export interface ProductionMilestonePreviewRowVO {
  id?: Id | null;
  workflowRowId?: Id | null;
  nodeId?: Id | null;
  nodeName?: string | null;
  previousPlannedDate?: string | null;
  plannedDate?: string | null;
  sortOrder?: number | null;
  manualAdjustedFlag?: number | null;
  reason?: string | null;
}

/** 生产订单按交期排节点试算预览响应视图（含版本依据与新增/更新/保留三组结果）。 */
export interface ProductionMilestonePreviewVO {
  periodId: Id;
  periodName?: string | null;
  periodVersion: number;
  workflowId: Id;
  workflowVersion: number;
  nodeVersions: Record<Id, number>;
  startDate?: string | null;
  endDate?: string | null;
  added: ProductionMilestonePreviewRowVO[];
  updated: ProductionMilestonePreviewRowVO[];
  kept: ProductionMilestonePreviewRowVO[];
}

/** 整单保存确认重排时的新增自动节点项。 */
export interface MilestoneRescheduleAddedDTO {
  workflowRowId: Id;
  nodeId: Id;
  plannedDate: string;
}

/** 整单保存确认重排时的更新自动节点项。 */
export interface MilestoneRescheduleUpdatedDTO {
  id: Id;
  workflowRowId: Id;
  plannedDate: string;
}

/** 整单保存随订单一并提交的确认重排载荷。 */
export interface MilestoneRescheduleDTO {
  periodId: Id;
  periodVersion: number;
  workflowId: Id;
  workflowVersion: number;
  nodeVersions: Record<Id, number>;
  added: MilestoneRescheduleAddedDTO[];
  updated: MilestoneRescheduleUpdatedDTO[];
}

export type SheetRow = {
  id?: string;
  itemId?: string;
  itemCode?: string;
  childItemId?: Id;
  childItemCode?: string;
  materialId?: string;
  materialCode?: string;
  materialName?: string;
  accessoryFlag?: boolean;
  sourceVersion?: number;
  nodeId?: Id | null;
  workflowRowId?: Id | null;
  manualAdjustedFlag?: number | null;
  [key: string]: string | number | boolean | null | undefined;
};
export interface Order {
  productionReview?: Partial<Record<'submitted' | 'released' | 'colors' | 'packing' | 'hours' | 'instructions' | 'fabric' | 'accessory', boolean>>;
  suitChoices?: { setItemId: Id; childItemId: Id; childItemCode: string }[];
  warningLinked?: boolean;
  sampleLinked?: boolean;
  skuSelectionLocked?: boolean;
  extensions?: Record<string, string[]>;
  requestType?: 'ORDER' | 'SUPPLEMENT' | 'INDEPENDENT';
  autoCloseOddments?: boolean;
  productionBom?: SheetRow[];
  measurements?: SheetRow[];
  ratioPlans?: SheetRow[];
  milestones?: SheetRow[];
  orderClass?: string;
  plannedOfflineDate?: string;
  sizeUnit?: string;
  periodId?: Id | null;
  periodName?: string;
  removedMilestoneIds?: Id[];
  milestoneReschedule?: MilestoneRescheduleDTO | null;
  paymentStages?: string;
  installments?: SettlementRow[];
  expenses?: SettlementRow[];
  notice?: string;
  actualTaxRate?: string;
  cutDate?: string;
  exFactoryDate?: string;
  shipDate?: string;
  extendedDate?: string;
  cycleDays?: number;
  difficulty?: string;
  priority?: string;
  wave?: string;
  salesmanId?: Id;
  salesmanName?: string;
  merchandiserId?: Id;
  merchandiserName?: string;
  onlineOrderNo?: string;
  purchaseSeason?: string;
  purchaseWave?: string;
  recheckedAt?: string;
  factoryFinancedAt?: string;
  adjustmentReason?: string;
  adjustmentReply?: string;
  adjustmentStatus?: string;
  poSummary?: string;
  itemSummary?: string;
  season?: string;
  yearName?: string;
  productionRemark?: string;
  packingRemark?: string;
  deliveryType?: string;
  invoiceType?: string;
  payDate?: string;
  payPeriod?: string;
  takeMan?: string;
  takePhone?: string;
  takeAddress?: string;
  shipPlace?: string;
  destination?: string;
  termsTw?: string;
  termsEn?: string;
  id?: Id;
  orderDate?: string;
  deliveryDate?: string;
  partyId?: Id;
  companyId?: Id;
  ownerId?: Id;
  currencyId?: Id;
  exchangeRate?: string;
  contactName?: string;
  phone?: string;
  warehouse?: string;
  externalNo?: string;
  orderType?: string;
  deliveryAddressId?: Id;
  deliveryAddress?: string;
  transportId?: Id;
  deliveryCompanyId?: Id;
  supplierAddressId?: Id;
  payType?: string;
  bankAccountId?: Id;
  contractTitleId?: Id;
  covenantId?: Id;
  terms?: string;
  taxRate?: string;
  factoryId?: Id;
  brandId?: Id;
  standardId?: Id;
  customerStyle?: string;
  remark?: string;
  attachmentIds?: string[];
  orderPictures?: Id[];
  orderPictureNotes?: string[];
  orderPictureSort?: Id[];
  orderPictureFiles?: UploadPreviewFile[];
  lines?: Line[];
  orderNo?: string;
  status?: string;
  reason?: string;
  totalQty?: string;
  totalAmount?: string;
  localAmount?: string;
  approvedBy?: Id;
  approvedAt?: string;
  financeBy?: Id;
  financeAt?: string;
  version?: number;
  attachmentFiles?: UploadPreviewFile[];
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
  partyName?: string;
  companyName?: string;
  ownerName?: string;
  currencyName?: string;
  deliveryAddressName?: string;
  transportName?: string;
  deliveryCompanyName?: string;
  supplierAddressName?: string;
  bankAccountName?: string;
  contractTitleName?: string;
  covenantName?: string;
  factoryName?: string;
  brandName?: string;
  standardName?: string;
  approvedByName?: string;
  financeByName?: string;
}
export const kinds = {
  fabricRequisition: { title: '面料申购单', perm: 'order:fabricrequisition', tableId: TABLE_ID_CONST.BUSINESS.FABRIC_REQUISITION },
  accessoryRequisition: { title: '辅料申购单', perm: 'order:accessoryrequisition', tableId: TABLE_ID_CONST.BUSINESS.ACCESSORY_REQUISITION },
  fabricPurchase: { title: '面料采购单', perm: 'order:fabricpurchase', tableId: TABLE_ID_CONST.BUSINESS.FABRIC_PURCHASE },
  accessoryPurchase: { title: '辅料采购单', perm: 'order:accessorypurchase', tableId: TABLE_ID_CONST.BUSINESS.ACCESSORY_PURCHASE },
  productionOrder: { title: '生产订单', perm: 'order:productionorder', tableId: TABLE_ID_CONST.BUSINESS.PRODUCTION_ORDER },
} as const;
export type Kind = keyof typeof kinds;
export const headerKeys = [
  'requestType',
  'autoCloseOddments',
  'orderClass',
  'plannedOfflineDate',
  'sizeUnit',
  'periodName',
  'paymentStages',
  'exFactoryDate',
  'shipDate',
  'extendedDate',
  'cycleDays',
  'difficulty',
  'priority',
  'wave',
  'salesmanId',
  'merchandiserId',
  'onlineOrderNo',
  'purchaseSeason',
  'purchaseWave',
  'notice',
  'actualTaxRate',
  'cutDate',
  'installments',
  'expenses',
  'orderDate',
  'deliveryDate',
  'partyId',
  'companyId',
  'ownerId',
  'currencyId',
  'exchangeRate',
  'contactName',
  'phone',
  'warehouse',
  'externalNo',
  'orderType',
  'deliveryAddressId',
  'deliveryAddress',
  'transportId',
  'deliveryCompanyId',
  'supplierAddressId',
  'payType',
  'bankAccountId',
  'contractTitleId',
  'covenantId',
  'terms',
  'taxRate',
  'factoryId',
  'brandId',
  'standardId',
  'customerStyle',
  'remark',
  'attachmentIds',
  'orderPictures',
  'orderPictureNotes',
  'orderPictureSort',
  'lines',
  'season',
  'yearName',
  'productionRemark',
  'packingRemark',
  'deliveryType',
  'invoiceType',
  'payDate',
  'payPeriod',
  'takeMan',
  'takePhone',
  'takeAddress',
  'shipPlace',
  'destination',
  'termsTw',
  'termsEn',
] as const;
export const lineKeys = [
  'suggestedSupplierId',
  'requisitionLineId',
  'orderColorCode',
  'orderColor',
  'orderSize',
  'orderQty',
  'singleQty',
  'usageUnit',
  'lineSeason',
  'lineWave',
  'supplierColor',
  'purpose',
  'minQty',
  'priceType',
  'mateSource',
  'itemId',
  'spec',
  'color',
  'sizeName',
  'unitName',
  'quantity',
  'price',
  'rolls',
  'dueDate',
  'note',
  'po',
  'customerColorCode',
  'customerColor',
  'colorNameEn',
  'colorCode',
  'countryName',
  'loadPort',
  'arrivalPort',
  'transportName',
  'originalDueDate',
  'factoryDueDate',
  'channel',
  'mainMark',
  'sideMark',
  'costPrice',
  'processingPrice',
  'customsPrice',
  'ratio',
  'ratioQty',
  'supplierColorCode',
  'supplierItemCode',
  'batchNo',
  'weight',
  'width',
  'lossRate',
  'overRate',
  'supplierUnit',
  'unitRate',
  'supplierQty',
  'supplierPrice',
  'plannedDueDate',
  'part',
  'paperWeight',
  'tareWeight',
  'rollWeight',
  'metersPerKg',
  'netPrice',
  'productionNo',
  'styleCode',
] as const;
export const labels: Record<string, string> = {
  requestType: '申购类型',
  autoCloseOddments: '采购余料结案',
  requisitionClosed: '申购余料已结案',
  suggestedSupplierId: '建议供应商',
  cuttingPlanId: '超裁来源',
  requisitionLineId: '来源申购',
  requisitionNo: '申购单号',
  processingNo: '物料加工单号',
  purchasedQuantity: '已转采购',
  receivedQty: '已收货',
  transitQty: '未收在途',
  qualifiedQty: '合格数量',
  stockInQty: '已入库',
  rejectedReturnQty: '不良退货',
  returnedQty: '入库后退货',
  scheduledQty: '已排产',
  finishedQty: '合格报工',
  outsourcedQty: '已外发',
  acceptedQty: '验收合格',
  remainingQty: '待转采购',
  orderClass: '订单类别',
  plannedOfflineDate: '最晚下线日期',
  sizeUnit: '尺寸单位',
  periodName: '生产周期方案',
  paymentStages: '付款期数',
  orderColorCode: '成衣色号',
  orderColor: '成衣颜色',
  orderSize: '成衣尺码',
  orderQty: '订单数',
  singleQty: '单耗',
  plannedQty: '计划采购量',
  usageUnit: '用量单位',
  lineSeason: '季节',
  lineWave: '波段',
  supplierColor: '供应商颜色',
  purpose: '用途',
  minQty: '起订量',
  priceType: '价格类型',
  mateSource: '物料来源',
  exFactoryDate: '出厂日期',
  shipDate: '页面发货日期',
  extendedDate: '延期交货日期',
  cycleDays: '生产周期（天）',
  difficulty: '生产难度',
  priority: '优先级',
  wave: '波段',
  salesmanId: '业务员',
  merchandiserId: '生产跟单',
  onlineOrderNo: '网购订单号',
  purchaseSeason: '季节',
  purchaseWave: '波段',
  notice: '注意事项',
  actualTaxRate: '实收税点（%）',
  cutDate: '开裁日期',
  installments: '分期付款',
  expenses: '其它费用',
  season: '季节',
  yearName: '年份',
  productionRemark: '生产要求',
  packingRemark: '包装要求',
  deliveryType: '交货方式',
  invoiceType: '发票类型',
  payDate: '付款日期',
  payPeriod: '账期',
  takeMan: '收货人',
  takePhone: '收货电话',
  takeAddress: '收货地点',
  shipPlace: '发运地',
  destination: '目的地',
  termsTw: '繁体条款',
  termsEn: '英文条款',
  po: 'PO',
  customerColorCode: '客户色号',
  customerColor: '客户颜色',
  colorNameEn: '英文颜色',
  colorCode: '色号',
  countryName: '国家地区',
  loadPort: '装运港',
  arrivalPort: '目的港',
  transportName: '运输方式',
  originalDueDate: '原交期',
  factoryDueDate: '工厂交期',
  channel: '渠道',
  mainMark: '正唛',
  sideMark: '侧唛',
  costPrice: '成本价',
  processingPrice: '加工单价',
  customsPrice: '报关单价',
  ratio: '配比',
  ratioQty: '配比数量',
  supplierColorCode: '供应商色号',
  supplierItemCode: '供应商料号',
  batchNo: '批号',
  weight: '克重',
  width: '幅宽',
  lossRate: '损耗率（%）',
  overRate: '超交比例（%）',
  supplierUnit: '供应商单位',
  unitRate: '换算率',
  supplierQty: '供应商数量',
  supplierPrice: '供应商单价',
  plannedDueDate: '计划交期',
  part: '使用部位',
  paperWeight: '纸筒',
  tareWeight: '空差',
  rollWeight: '整布重量',
  metersPerKg: '每公斤米数',
  netPrice: '净价',
  productionNo: '生产单号',
  styleCode: '款号',
  orderDate: '开单日期',
  deliveryDate: '交货日期',
  partyId: '供应商或客户',
  companyId: '公司',
  ownerId: '经办人',
  currencyId: '币种',
  exchangeRate: '汇率',
  contactName: '联系人',
  phone: '联系电话',
  warehouse: '仓库',
  externalNo: '外部单号',
  orderType: '业务类型',
  deliveryAddressId: '送货地址',
  deliveryAddress: '收货地址',
  transportId: '运输方式',
  deliveryCompanyId: '送货公司',
  supplierAddressId: '供应商地址',
  payType: '付款方式',
  bankAccountId: '本方银行账号',
  contractTitleId: '采购合同抬头',
  covenantId: '合同条款',
  terms: '条款正文',
  taxRate: '税率（%）',
  factoryId: '指定加工厂',
  brandId: '品牌',
  standardId: '执行标准',
  customerStyle: '客户款号',
  remark: '备注',
  attachmentIds: '附件',
  orderPictures: '单据图片',
  orderPictureNotes: '图片备注',
  orderPictureSort: '图片顺序',
  lines: '单据明细',
  itemId: '物料或款号',
  spec: '规格',
  color: '颜色',
  sizeName: '尺码',
  skuId: '订单规格',
  salesSkuBarcode: '来源销售规格',
  unitName: '单位',
  quantity: '数量',
  price: '单价',
  rolls: '匹数',
  dueDate: '明细交期',
  note: '明细备注',
  orderNo: '单据编号',
  status: '单据状态',
  reason: '拒绝原因',
  totalQty: '总数量',
  totalAmount: '总金额',
  localAmount: '本币金额',
  approvedBy: '审核人',
  approvedAt: '审核时间',
  financeBy: '财审人',
  financeAt: '财审时间',
  itemCode: '档案编码',
  itemName: '档案名称',
  amount: '金额',
};
export const statusNames: Record<string, string> = { DRAFT: '待审核', APPROVED: '待财审', FINANCED: '已财审', CLOSED: '已结案', CANCELLED: '已作废' };
export const actions: Record<string, string> = {
  delete: '删除',
  submit: '提交',
  withdraw: '撤回提交',
  recheck: '复审',
  unrecheck: '撤销复审',
  factoryFinance: '工厂财审',
  unfactoryFinance: '撤销工厂财审',
  approve: '审核',
  reject: '拒绝',
  unapprove: '反审核',
  finance: '财审',
  unfinance: '反财审',
  close: '结案',
  reopen: '反结案',
  cancel: '作废',
  restore: '恢复',
};
export const transitions: Record<string, string[]> = {
  DRAFT: ['approve', 'reject', 'cancel', 'delete'],
  APPROVED: ['finance', 'reject', 'unapprove'],
  FINANCED: ['close', 'unfinance'],
  CLOSED: ['reopen'],
  CANCELLED: ['restore'],
};
export const isRequisition = (kind: Kind) => kind === 'fabricRequisition' || kind === 'accessoryRequisition';
export const isFabric = (kind: Kind) => kind === 'fabricPurchase' || kind === 'fabricRequisition';
export function purchaseActionAllowed(op: string, row: Order, view: (key: string) => boolean) {
  if (op === 'recheck' || op === 'unrecheck') return view('recheckedAt') && !!row.recheckedAt === (op === 'unrecheck');
  if (op === 'factoryFinance' || op === 'unfactoryFinance')
    return view('factoryFinancedAt') && !!row.factoryFinancedAt === (op === 'unfactoryFinance');
  if (op === 'reject' || op === 'unapprove') return !row.recheckedAt && !row.factoryFinancedAt;
  return true;
}
export function workflow(kind: Kind) {
  if (kind === 'fabricPurchase' || kind === 'accessoryPurchase')
    return {
      statusNames: { ...statusNames, SUBMITTED: '已提交' } as Record<string, string>,
      transitions: {
        ...transitions,
        DRAFT: ['submit', ...transitions.DRAFT],
        SUBMITTED: ['approve', 'reject', 'withdraw'],
        APPROVED: ['recheck', 'unrecheck', 'factoryFinance', 'unfactoryFinance', ...transitions.APPROVED],
      } as Record<string, string[]>,
    };
  if (!isRequisition(kind)) return { statusNames, transitions };
  return {
    statusNames: { ...statusNames, SUBMITTED: '已提交', APPROVED: '已审核' } as Record<string, string>,
    transitions: {
      ...transitions,
      DRAFT: ['submit', ...transitions.DRAFT],
      SUBMITTED: ['approve', 'reject', 'withdraw'],
      APPROVED: ['finance', 'close', 'reject', 'unapprove'],
    } as Record<string, string[]>,
  };
}
type ImportRow = Record<(typeof headerKeys)[number] | (typeof lineKeys)[number] | 'groupKey', string>;
export const importColumns: (ExcelImportColumn<ImportRow> & { production?: boolean })[] = [
  { field: 'groupKey', title: '分组号' },
  { field: 'requestType', title: '申购类型', production: false },
  { field: 'orderDate', title: '开单日期' },
  { field: 'deliveryDate', title: '交货日期' },
  { field: 'partyId', title: '供应商或客户名称' },
  { field: 'externalNo', title: '外部单号' },
  { field: 'itemId', title: '物料编码或款号' },
  { field: 'spec', title: '规格' },
  { field: 'color', title: '颜色' },
  { field: 'sizeName', title: '尺码' },
  { field: 'unitName', title: '单位' },
  { field: 'quantity', title: '数量' },
  { field: 'price', title: '单价' },
  { field: 'note', title: '明细备注' },
  { field: 'companyId', title: '公司名称' },
  { field: 'ownerId', title: '经办人姓名' },
  { field: 'currencyId', title: '币种名称' },
  { field: 'exchangeRate', title: '汇率' },
  { field: 'contactName', title: '联系人' },
  { field: 'phone', title: '联系电话' },
  { field: 'warehouse', title: '仓库' },
  { field: 'orderType', title: '单据类型' },
  { field: 'deliveryAddressId', title: '送货地址档案' },
  { field: 'deliveryAddress', title: '收货地址' },
  { field: 'transportId', title: '运输方式' },
  { field: 'deliveryCompanyId', title: '送货公司' },
  { field: 'remark', title: '备注' },
  { field: 'dueDate', title: '明细交期' },
  { field: 'rolls', title: '匹数', production: false },
  { field: 'supplierAddressId', title: '供应商地址', production: false },
  { field: 'payType', title: '付款方式', production: false },
  { field: 'bankAccountId', title: '本方账户简称', production: false },
  { field: 'covenantId', title: '合同条款', production: false },
  { field: 'terms', title: '条款正文', production: false },
  { field: 'taxRate', title: '税率（%）', production: false },
  { field: 'factoryId', title: '指定加工厂', production: true },
  { field: 'brandId', title: '品牌', production: true },
  { field: 'standardId', title: '执行标准', production: true },
  { field: 'customerStyle', title: '客户款号', production: true },
  { field: 'po', title: 'PO', production: true },
  { field: 'customerColorCode', title: '客户色号', production: true },
  { field: 'customerColor', title: '客户颜色', production: true },
  { field: 'colorCode', title: '色号', production: true },
  { field: 'countryName', title: '国家地区', production: true },
  { field: 'loadPort', title: '装运港', production: true },
  { field: 'arrivalPort', title: '目的港', production: true },
  { field: 'transportName', title: '明细运输方式', production: true },
  { field: 'originalDueDate', title: '原交期', production: true },
  { field: 'factoryDueDate', title: '工厂交期', production: true },
  { field: 'channel', title: '渠道', production: true },
  { field: 'mainMark', title: '正唛', production: true },
  { field: 'sideMark', title: '侧唛', production: true },
  { field: 'costPrice', title: '成本价', production: true },
  { field: 'processingPrice', title: '加工单价', production: true },
  { field: 'customsPrice', title: '报关单价', production: true },
  { field: 'ratio', title: '配比', production: true },
  { field: 'ratioQty', title: '配比数量', production: true },
  { field: 'colorCode', title: '色号', production: false },
  { field: 'supplierColorCode', title: '供应商色号', production: false },
  { field: 'supplierItemCode', title: '供应商料号', production: false },
  { field: 'batchNo', title: '批号', production: false },
  { field: 'weight', title: '克重', production: false },
  { field: 'width', title: '幅宽', production: false },
  { field: 'lossRate', title: '损耗率（%）', production: false },
  { field: 'overRate', title: '超交比例（%）', production: false },
  { field: 'supplierUnit', title: '供应商单位', production: false },
  { field: 'unitRate', title: '换算率', production: false },
  { field: 'supplierQty', title: '供应商数量', production: false },
  { field: 'supplierPrice', title: '供应商单价', production: false },
  { field: 'plannedDueDate', title: '计划交期', production: false },
  { field: 'part', title: '使用部位', production: false },
  { field: 'paperWeight', title: '纸筒', production: false },
  { field: 'tareWeight', title: '空差', production: false },
  { field: 'rollWeight', title: '整布重量', production: false },
  { field: 'metersPerKg', title: '每公斤米数', production: false },
  { field: 'netPrice', title: '净价', production: false },
  { field: 'productionNo', title: '生产单号', production: false },
  { field: 'styleCode', title: '款号', production: false },
  { field: 'deliveryType', title: '交货方式', production: false },
  { field: 'invoiceType', title: '发票类型', production: false },
  { field: 'payDate', title: '付款日期', production: false },
  { field: 'payPeriod', title: '账期', production: false },
  { field: 'takeMan', title: '收货人', production: false },
  { field: 'takePhone', title: '收货电话', production: false },
  { field: 'takeAddress', title: '收货地点', production: false },
  { field: 'shipPlace', title: '发运地', production: false },
  { field: 'destination', title: '目的地', production: false },
  { field: 'termsTw', title: '繁体条款', production: false },
  { field: 'termsEn', title: '英文条款', production: false },
  { field: 'season', title: '季节', production: true },
  { field: 'yearName', title: '年份', production: true },
  { field: 'productionRemark', title: '生产要求', production: true },
  { field: 'packingRemark', title: '包装要求', production: true },
  { field: 'notice', title: '注意事项', production: false },
  { field: 'actualTaxRate', title: '实收税点（%）', production: false },
  { field: 'cutDate', title: '开裁日期', production: false },
  { field: 'exFactoryDate', title: '出厂日期', production: true },
  { field: 'shipDate', title: '发货日期', production: true },
  { field: 'extendedDate', title: '延期交货日期', production: true },
  { field: 'cycleDays', title: '生产周期', production: true },
  { field: 'difficulty', title: '生产难度', production: true },
  { field: 'priority', title: '优先级', production: true },
  { field: 'wave', title: '波段', production: true },
  { field: 'salesmanId', title: '业务员', production: true },
  { field: 'merchandiserId', title: '生产跟单', production: true },
  { field: 'onlineOrderNo', title: '网购订单号', production: false },
  { field: 'purchaseSeason', title: '采购季节', production: false },
  { field: 'purchaseWave', title: '采购波段', production: false },
  { field: 'orderClass', title: '订单类别', production: true },
  { field: 'plannedOfflineDate', title: '最晚下线日期', production: true },
  { field: 'sizeUnit', title: '尺寸单位', production: true },
  { field: 'periodName', title: '生产周期方案', production: true },
  { field: 'colorNameEn', title: '英文颜色', production: true },
  { field: 'paymentStages', title: '付款期数', production: false },
  { field: 'orderColorCode', title: '成衣色号', production: false },
  { field: 'orderColor', title: '成衣颜色', production: false },
  { field: 'orderSize', title: '成衣尺码', production: false },
  { field: 'orderQty', title: '订单数', production: false },
  { field: 'singleQty', title: '单耗', production: false },
  { field: 'usageUnit', title: '用量单位', production: false },
  { field: 'lineSeason', title: '明细季节', production: false },
  { field: 'lineWave', title: '明细波段', production: false },
  { field: 'supplierColor', title: '供应商颜色', production: false },
  { field: 'purpose', title: '用途', production: false },
  { field: 'minQty', title: '起订量', production: false },
  { field: 'priceType', title: '价格类型', production: false },
  { field: 'mateSource', title: '物料来源', production: false },
  { field: 'po', title: 'PO', production: false },
  { field: 'suggestedSupplierId', title: '建议供应商', production: false },
];
// 与服务端申购模板一致，供应商结算项和采购合同不在申购环节录入。
const purchaseOnly = new Set([
  'orderType',
  'payType',
  'paymentStages',
  'supplierAddressId',
  'bankAccountId',
  'actualTaxRate',
  'invoiceType',
  'payPeriod',
  'payDate',
  'onlineOrderNo',
  'terms',
  'termsEn',
  'termsTw',
  'notice',
  'covenantId',
]);
export function orderImportColumns(kind: Kind) {
  return importColumns.filter((column) => {
    if (column.field === 'suggestedSupplierId') return isRequisition(kind);
    if (isRequisition(kind)) return column.field === 'factoryId' || (column.production !== true && !purchaseOnly.has(column.field));
    return column.field !== 'requestType' && (column.production == null || column.production === (kind === 'productionOrder'));
  });
}
function fabricPurchaseApi() {
  const importer: ExcelImportApi<ImportRow> = {
    downloadTemplate: () => getDownload('/admin/order/fabric-purchase/import-template'),
    importExcel: async (file) => {
      const form = new FormData();
      form.append('file', file);
      return (await postRequest('/admin/order/fabric-purchase/imports/excel', form)).data as ExcelImportResultVO<ImportRow>;
    },
    importRows: async (rows) => (await postRequest('/admin/order/fabric-purchase/imports', { rows })).data as ExcelImportResultVO<ImportRow>,
  };
  return {
    importer,
    page: (params: object) => getRequest('/admin/order/fabric-purchase/page', params) as unknown as Promise<ResponseModel<PageResultModel<Order>>>,
    history: (id: Id) =>
      getRequest(`/admin/order/fabric-purchase/${id}/history`) as unknown as Promise<ResponseModel<{ time: string; operation: string }[]>>,
    detail: (id: Id) => getRequest(`/admin/order/fabric-purchase/${id}`) as unknown as Promise<ResponseModel<Order>>,
    save: (data: object, edit: boolean, config?: { params: { pageActions: string } }) =>
      edit ? putRequest('/admin/order/fabric-purchase', data, ...(config ? [config] : [])) : postRequest('/admin/order/fabric-purchase', data, ...(config ? [config] : [])),
    action: (op: string, row: Order, reason?: string) => {
      const command = { id: row.id, version: row.version, reason };
      return op === 'delete' ? deleteRequest('/admin/order/fabric-purchase', command) : putRequest(`/admin/order/fabric-purchase/${op}`, command);
    },
    exportRows: (params: object) => getDownload('/admin/order/fabric-purchase/exports', params),
  };
}

function accessoryPurchaseApi() {
  const importer: ExcelImportApi<ImportRow> = {
    downloadTemplate: () => getDownload('/admin/order/accessory-purchase/import-template'),
    importExcel: async (file) => {
      const form = new FormData();
      form.append('file', file);
      return (await postRequest('/admin/order/accessory-purchase/imports/excel', form)).data as ExcelImportResultVO<ImportRow>;
    },
    importRows: async (rows) => (await postRequest('/admin/order/accessory-purchase/imports', { rows })).data as ExcelImportResultVO<ImportRow>,
  };
  return {
    importer,
    page: (params: object) => getRequest('/admin/order/accessory-purchase/page', params) as unknown as Promise<ResponseModel<PageResultModel<Order>>>,
    history: (id: Id) =>
      getRequest(`/admin/order/accessory-purchase/${id}/history`) as unknown as Promise<ResponseModel<{ time: string; operation: string }[]>>,
    detail: (id: Id) => getRequest(`/admin/order/accessory-purchase/${id}`) as unknown as Promise<ResponseModel<Order>>,
    save: (data: object, edit: boolean, config?: { params: { pageActions: string } }) =>
      edit ? putRequest('/admin/order/accessory-purchase', data, ...(config ? [config] : [])) : postRequest('/admin/order/accessory-purchase', data, ...(config ? [config] : [])),
    action: (op: string, row: Order, reason?: string) => {
      const command = { id: row.id, version: row.version, reason };
      return op === 'delete'
        ? deleteRequest('/admin/order/accessory-purchase', command)
        : putRequest(`/admin/order/accessory-purchase/${op}`, command);
    },
    exportRows: (params: object) => getDownload('/admin/order/accessory-purchase/exports', params),
  };
}

function productionOrderApi() {
  const importer: ExcelImportApi<ImportRow> = {
    downloadTemplate: () => getDownload('/admin/order/production-order/import-template'),
    importExcel: async (file) => {
      const form = new FormData();
      form.append('file', file);
      return (await postRequest('/admin/order/production-order/imports/excel', form)).data as ExcelImportResultVO<ImportRow>;
    },
    importRows: async (rows) => (await postRequest('/admin/order/production-order/imports', { rows })).data as ExcelImportResultVO<ImportRow>,
  };
  return {
    importer,
    page: (params: object) => getRequest('/admin/order/production-order/page', params) as unknown as Promise<ResponseModel<PageResultModel<Order>>>,
    history: (id: Id) =>
      getRequest(`/admin/order/production-order/${id}/history`) as unknown as Promise<ResponseModel<{ time: string; operation: string }[]>>,
    detail: (id: Id) => getRequest(`/admin/order/production-order/${id}`) as unknown as Promise<ResponseModel<Order>>,
    save: (data: object, edit: boolean, config?: { params: { pageActions: string } }) =>
      edit ? putRequest('/admin/order/production-order', data, ...(config ? [config] : [])) : postRequest('/admin/order/production-order', data, ...(config ? [config] : [])),
    action: (op: string, row: Order, reason?: string) => {
      const command = { id: row.id, version: row.version, reason };
      return op === 'delete' ? deleteRequest('/admin/order/production-order', command) : putRequest(`/admin/order/production-order/${op}`, command);
    },
    exportRows: (params: object) => getDownload('/admin/order/production-order/exports', params),
    /** 生产订单按交期排节点试算预览（不写库、不发号）。 */
    previewMilestones: (input: ProductionMilestonePreviewDTO) =>
      postRequest('/admin/order/production-order/milestone-preview', input) as unknown as Promise<ResponseModel<ProductionMilestonePreviewVO>>,
  };
}

function fabricRequisitionApi() {
  const importer: ExcelImportApi<ImportRow> = {
    downloadTemplate: () => getDownload('/admin/order/fabric-requisition/import-template'),
    importExcel: async (file) => {
      const form = new FormData();
      form.append('file', file);
      return (await postRequest('/admin/order/fabric-requisition/imports/excel', form)).data as ExcelImportResultVO<ImportRow>;
    },
    importRows: async (rows) => (await postRequest('/admin/order/fabric-requisition/imports', { rows })).data as ExcelImportResultVO<ImportRow>,
  };
  return {
    importer,
    page: (params: object) => getRequest('/admin/order/fabric-requisition/page', params) as unknown as Promise<ResponseModel<PageResultModel<Order>>>,
    history: (id: Id) =>
      getRequest(`/admin/order/fabric-requisition/${id}/history`) as unknown as Promise<ResponseModel<{ time: string; operation: string }[]>>,
    detail: (id: Id) => getRequest(`/admin/order/fabric-requisition/${id}`) as unknown as Promise<ResponseModel<Order>>,
    save: (data: object, edit: boolean, config?: { params: { pageActions: string } }) =>
      edit ? putRequest('/admin/order/fabric-requisition', data, ...(config ? [config] : [])) : postRequest('/admin/order/fabric-requisition', data, ...(config ? [config] : [])),
    action: (op: string, row: Order, reason?: string) => {
      const command = { id: row.id, version: row.version, reason };
      return op === 'delete'
        ? deleteRequest('/admin/order/fabric-requisition', command)
        : putRequest(`/admin/order/fabric-requisition/${op}`, command);
    },
    exportRows: (params: object) => getDownload('/admin/order/fabric-requisition/exports', params),
  };
}

function accessoryRequisitionApi() {
  const importer: ExcelImportApi<ImportRow> = {
    downloadTemplate: () => getDownload('/admin/order/accessory-requisition/import-template'),
    importExcel: async (file) => {
      const form = new FormData();
      form.append('file', file);
      return (await postRequest('/admin/order/accessory-requisition/imports/excel', form)).data as ExcelImportResultVO<ImportRow>;
    },
    importRows: async (rows) => (await postRequest('/admin/order/accessory-requisition/imports', { rows })).data as ExcelImportResultVO<ImportRow>,
  };
  return {
    importer,
    page: (params: object) =>
      getRequest('/admin/order/accessory-requisition/page', params) as unknown as Promise<ResponseModel<PageResultModel<Order>>>,
    history: (id: Id) =>
      getRequest(`/admin/order/accessory-requisition/${id}/history`) as unknown as Promise<ResponseModel<{ time: string; operation: string }[]>>,
    detail: (id: Id) => getRequest(`/admin/order/accessory-requisition/${id}`) as unknown as Promise<ResponseModel<Order>>,
    save: (data: object, edit: boolean, config?: { params: { pageActions: string } }) =>
      edit ? putRequest('/admin/order/accessory-requisition', data, ...(config ? [config] : [])) : postRequest('/admin/order/accessory-requisition', data, ...(config ? [config] : [])),
    action: (op: string, row: Order, reason?: string) => {
      const command = { id: row.id, version: row.version, reason };
      return op === 'delete'
        ? deleteRequest('/admin/order/accessory-requisition', command)
        : putRequest(`/admin/order/accessory-requisition/${op}`, command);
    },
    exportRows: (params: object) => getDownload('/admin/order/accessory-requisition/exports', params),
  };
}

export interface PurchaseSelection {
  selectionStamp?: string;
  selectionConfirmed?: boolean;
  selectionReason?: string;
}

export interface RequisitionPurchase {
  id: Id;
  version: number;
  lines: (PurchaseSelection & { id: Id; partyId: Id; quantity: string; purchasedQuantity: string })[];
}

/** 分供应商创建采购草稿，仅传入行键、本次选择与并发校验信息。 */
export function purchaseBySupplier(source: 'fabricRequisition' | 'accessoryRequisition', input: RequisitionPurchase) {
  return (source === 'fabricRequisition'
    ? postRequest('/admin/order/fabric-requisition/purchases', input)
    : postRequest('/admin/order/accessory-requisition/purchases', input)) as unknown as Promise<ResponseModel<Id[]>>;
}

export function orderApi(kind: 'productionOrder'): ReturnType<typeof productionOrderApi>;
export function orderApi(kind: Exclude<Kind, 'productionOrder'>): ReturnType<typeof fabricPurchaseApi>;
export function orderApi(kind: Kind): ReturnType<typeof productionOrderApi> | ReturnType<typeof fabricPurchaseApi>;
export function orderApi(kind: Kind) {
  return {
    fabricRequisition: fabricRequisitionApi,
    accessoryRequisition: accessoryRequisitionApi,
    fabricPurchase: fabricPurchaseApi,
    accessoryPurchase: accessoryPurchaseApi,
    productionOrder: productionOrderApi,
  }[kind]();
}

export interface BomConsumption {
  id: Id;
  quantity?: string;
  lossRate?: string;
}
export const bomAdjustmentApi = {
  adjust: (data: { id: Id; version: number; rows: BomConsumption[] }) =>
    putRequest('/admin/order/production-order/bom/adjustments', data) as unknown as Promise<ResponseModel<number>>,
  refresh: (data: { id: Id; version: number }) =>
    putRequest('/admin/order/production-order/bom/snapshots', data) as unknown as Promise<ResponseModel<number>>,
};
export const adjustmentApi = {
  apply: (data: object) => putRequest('/admin/order/production-order/adjustments', data),
  accept: (data: object) => putRequest('/admin/order/production-order/adjustments/accept', data),
  reject: (data: object) => putRequest('/admin/order/production-order/adjustments/reject', data),
};

export type AdjustmentLog = {
  id: Id;
  operation: string;
  time: string;
  operatorName?: string;
  positionNo: number;
  oldPo?: string;
  newPo?: string;
  oldQuantity?: string;
  newQuantity?: string;
  oldPrice?: string;
  newPrice?: string;
  adjustmentReason?: string;
  reply?: string;
};
export type PriceKind = 'fabricPurchase' | 'accessoryPurchase';
export const updatePurchasePrices = (kind: PriceKind, data: object) =>
  kind === 'fabricPurchase' ? putRequest('/admin/order/fabric-purchase/prices', data) : putRequest('/admin/order/accessory-purchase/prices', data);

export function purchasePriceHistory(kind: PriceKind, id: Id, pageNum: number, pageSize: number, query?: HeaderQuery) {
  const params = { ...query, pageNum, pageSize };
  return (kind === 'fabricPurchase'
    ? getRequest(`/admin/order/fabric-purchase/${id}/adjustments/history`, params)
    : getRequest(`/admin/order/accessory-purchase/${id}/adjustments/history`, params)) as unknown as Promise<ResponseModel<PageResultModel<AdjustmentLog>>>;
}
export const getAdjustmentHistory = (id: Id, pageNum: number, pageSize: number, query?: HeaderQuery) =>
  getRequest(`/admin/order/production-order/${id}/adjustments/history`, { ...query, pageNum, pageSize }) as unknown as Promise<
    ResponseModel<PageResultModel<AdjustmentLog>>
  >;
