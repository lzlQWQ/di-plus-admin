import type { Module } from '/@/components/business/design/modules';
import { supplyReference } from '/@/components/business/supply/references';
import type { Id } from '/@/types/id';
import type { CommonSelectParams, CommonSelectType } from './loaders';

// 按候选接口实际返回的主键登记。新增 loader 时必须明确来源，不能把类型名直接当作档案名。
type Source = Module | null | ((params: CommonSelectParams) => Module | undefined);

function finance({ financeKind, financeField, partnerType }: CommonSelectParams): Module | undefined {
  if (!financeKind) return;
  switch (financeField) {
    case 'partnerId':
      if (partnerType === 'CUSTOMER') return 'customer';
      if (partnerType === 'SUPPLIER') return 'partnerSupplier';
      if (partnerType === 'FACTORY') return 'partnerFactory';
      return;
    case 'currencyId': return 'basicCurrency';
    case 'accountId': return 'basicBankAccount';
    case 'subjectId': return 'supplySubject';
    case 'fabricPurchaseId': return 'fabricPurchase';
    case 'accessoryPurchaseId': return 'accessoryPurchase';
    case 'processId': return 'cooperationProcess';
    case 'processInId': return 'cooperationProcessin';
  }
}

function notice({ kind, field, sourceType }: CommonSelectParams): Module | undefined {
  if (!kind) return;
  if (field === 'warehouseId') return 'basicWarehouse';
  if (field === 'mpsId' && sourceType === 'plan') return 'mpsOrder';
  if (field !== 'sourceId') return;
  if (sourceType === 'plan') return 'materialPlan';
  if (sourceType === 'process') return 'cooperationProcess';
  if (sourceType === 'material') return 'cooperationMaterial';
}

function quality(params: CommonSelectParams, fabric: boolean): Module | undefined {
  switch (params.inspectionSource ?? 'RECEIPT') {
    case 'RECEIPT': return 'supplyReceipt';
    case 'INBOUND': return 'supplyInbound';
    case 'MATERIAL': return fabric ? 'materialItem' : 'materialAccessory';
    case 'DELIVERY': return fabric ? 'supplyFabricDelivery' : 'supplyAccessoryDelivery';
    case 'PURCHASE': return fabric ? 'fabricPurchase' : 'accessoryPurchase';
  }
}

const sources: Record<CommonSelectType, Source> = {
  schedule: ({ scheduleField }) => {
    if (scheduleField === 'factoryId') return 'partnerFactory';
    if (scheduleField === 'productionId') return 'productionOrder';
  },
  taskProduction: 'productionOrder',
  mpsSampleWarehouse: 'basicWarehouse',
  mpsSampleEmployee: null,
  materialProcess: ({ processSource }) => {
    if (!processSource) return;
    const sources = {
      DEVELOPMENT: 'materialDevelopment',
      FABRIC: 'materialItem',
      ACCESSORY: 'materialAccessory',
      OUTSOURCE: 'processOutsource',
      SUPPLIER: 'partnerSupplier',
      FACTORY: 'partnerFactory',
      STYLE: 'productItem',
    } as const;
    return sources[processSource];
  },
  mpsProduction: 'productionOrder',
  notice,
  sampleRepair: ({ repairField }) => repairField === 'repairReviewId' ? 'sampleReview' : undefined,
  salesOrder: ({ salesField }) => {
    if (salesField === 'customerId') return 'customer';
    if (salesField === 'skuId') return 'productBarcode';
    if (salesField === 'costMaterialId') return 'materialItem';
  },
  finance,
  stockMonthWarehouse: 'basicWarehouse',
  stockIncomingWarehouse: 'basicWarehouse',
  stockMaterialMonthWarehouse: 'basicWarehouse',
  fabricQualitySource: (params) => quality(params, true),
  accessoryQualitySource: (params) => quality(params, false),
  // 检验员、组织和登录账户不是人事档案，工厂类型为字典值。
  fabricQualityInspector: null,
  accessoryQualityInspector: null,
  ruleDepartment: null,
  department: null,
  processOutsourceFactoryType: null,
  user: null,
  userGroup: null,
  ruleWarehouse: 'basicWarehouse',
  palletWarehouse: 'basicWarehouse',
  palletLocation: 'basicLocation',
  ruleCategory: 'materialCategory',
  materialGalleryCategory: 'materialGalleryCategory',
  stockToolWarehouse: 'basicWarehouse',
  stockConsumeWarehouse: 'basicWarehouse',
  stockFinishedWarehouse: 'basicWarehouse',
  stockSummaryWarehouse: 'basicWarehouse',
  stockReportWarehouse: 'basicWarehouse',
  stockWarningWarehouse: 'basicWarehouse',
  customer: 'customer',
  productCategory: 'productCategory',
  annualSource: ({ annualSource }) => {
    if (annualSource === 'middleId' || annualSource === 'categoryId') return 'productCategory';
    if (annualSource === 'planId') return 'annualPlan';
  },
  basicCovenant: 'basicCovenant',
  productStandard: 'productStandard',
  productStyle: 'productStyle',
  supplySubject: 'supplySubject',
  basicCurrency: 'basicCurrency',
  workstationSource: ({ workstationSource }) => {
    switch (workstationSource) {
      case 'ORDER': return 'mpsOrder';
      case 'TEAM': return 'personnelTeam';
      case 'EMPLOYEE': return 'personnelEmployee';
      case 'GROUP':
      case 'MACHINE': return 'workstationEquipment';
    }
  },
  personnelEmployee: 'personnelEmployee',
  personnelTeam: 'personnelTeam',
  basicCountry: 'basicCountry',
  basicDeliveryCategory: 'basicDeliveryCategory',
  deliverySupplier: 'partnerSupplier',
  freightSupplier: 'partnerSupplier',
  basicTrade: 'basicTrade',
  basicTransport: 'basicTransport',
  basicBankAccount: 'basicBankAccount',
  basicDeliveryCompany: 'basicDeliveryCompany',
  basicDeliveryAddress: 'basicDeliveryAddress',
  basicCompany: 'basicCompany',
  productBrand: 'productBrand',
  productColor: 'productColor',
  productSizeGroup: 'productSizeGroup',
  productSuitPart: 'productSuitPart',
  productCraft: 'productCraft',
  productSizePart: 'productSizePart',
  processGroup: 'processGroup',
  dispatchJob: 'dispatchJob',
  dispatchInspection: 'dispatchJob',
  processOperation: 'processOperation',
  employeeOperation: 'processOperation',
  processPart: 'processPart',
  personnelGrade: 'personnelGrade',
  processIncoming: 'processIncoming',
  processOutsource: 'processOutsource',
  apsNode: 'apsNode',
  apsWorkflow: 'apsWorkflow',
  apsPeriod: 'apsPeriod',
};

export function selectReference(type: CommonSelectType, params: CommonSelectParams): Module | undefined {
  const source = sources[type];
  return typeof source === 'function' ? source(params) : source ?? undefined;
}

// 销售成本候选合并了同一物料表的两个独立授权范围。按原主键分别核对，不能用名称判断类别。
export function accessoryReference(type: CommonSelectType, params: CommonSelectParams): Module | undefined {
  return type === 'salesOrder' && params.salesField === 'costMaterialId' ? 'materialAccessory' : undefined;
}

export interface ReferenceOption {
  value: Id;
  materialId?: Id;
  referenceKeys?: Record<string, { source: string; id: Id }>;
}

export function inspectionKind(type: CommonSelectType): 'FabricQuality' | 'AccessoryQuality' | undefined {
  if (type === 'fabricQualitySource') return 'FabricQuality';
  if (type === 'accessoryQualitySource') return 'AccessoryQuality';
}

// 检验单据和采购明细另附物料。物料直检由主候选展示一次，未知来源不推断。
export function inspectionMaterialReference(type: CommonSelectType, params: CommonSelectParams): Module | undefined {
  const kind = inspectionKind(type);
  if (!kind || params.inspectionSource === 'MATERIAL' || !selectReference(type, params)) return;
  return kind === 'FabricQuality' ? 'materialItem' : 'materialAccessory';
}

export function inspectionMaterialId(type: CommonSelectType, params: CommonSelectParams, row: ReferenceOption): Id | undefined {
  const kind = inspectionKind(type);
  if (!kind || !inspectionMaterialReference(type, params)) return;
  return supplyReference(kind, 'materialId', row.materialId, row)?.id;
}

// 排产和采购检验选择的都是明细。只有候选接口明确授权的单头键可以用来读动态字段。
export function referenceId(type: CommonSelectType, params: CommonSelectParams, row: ReferenceOption): Id | undefined {
  const field = type === 'schedule' && params.scheduleField === 'productionId'
    ? 'productionId'
    : (type === 'fabricQualitySource' || type === 'accessoryQualitySource') && params.inspectionSource === 'PURCHASE'
      ? 'sourceId'
      : undefined;
  if (!field) return row.value;
  const key = row.referenceKeys?.[field];
  if (key && key.source === selectReference(type, params) && typeof key.id === 'string' && /^[1-9]\d*$/.test(key.id)) return key.id;
}
