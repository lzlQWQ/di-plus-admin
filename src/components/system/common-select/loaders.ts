import { galleryCategoryApi } from '/@/api/business/material/gallery/gallery-api';
import { apsNodeApi } from '/@/api/business/aps/node/node-api';
import type { ApsNodeOptionQueryDTO } from '/@/api/business/aps/node/node-model';
import { apsPeriodApi } from '/@/api/business/aps/period/period-api';
import type { ApsPeriodOptionQueryDTO } from '/@/api/business/aps/period/period-model';
import { apsWorkflowApi } from '/@/api/business/aps/workflow/workflow-api';
import type { ApsWorkflowOptionQueryDTO } from '/@/api/business/aps/workflow/workflow-model';
import { customerApi } from '/@/api/business/customer/customer-api';
import { sampleApi } from '/@/api/business/sample/sample-api';
import type { CustomerOptionQueryDTO } from '/@/api/business/customer/customer-model';
import { processGroupApi } from '/@/api/business/process/group/group-api';
import { processOperationApi } from '/@/api/business/process/operation/operation-api';
import { dispatchApi } from '/@/api/business/dispatch/dispatch-api';
import type { ProcessOperationOptionQueryDTO } from '/@/api/business/process/operation/operation-model';
import { personnelGradeApi } from '/@/api/business/personnel/grade/grade-api';
import { processIncomingApi } from '/@/api/business/process/incoming/incoming-api';
import { processOutsourceApi } from '/@/api/business/process/outsource/outsource-api';
import { materialProcessApi } from '/@/api/business/material/process/process-api';
import type { ProcessSource, ReferenceKey } from '/@/api/business/material/process/process-model';
import type { ProcessOutsourceOptionQueryDTO } from '/@/api/business/process/outsource/outsource-model';
import { processPartApi } from '/@/api/business/process/part/part-api';
import type { ProcessPartOptionQueryDTO } from '/@/api/business/process/part/part-model';
import { productCategoryApi } from '/@/api/business/product/category/category-api';
import { basicCovenantApi } from '/@/api/business/basic/covenant/covenant-api';
import { productStandardApi } from '/@/api/business/product/standard/standard-api';
import { productStyleApi } from '/@/api/business/product/style/style-api';
import { supplyApi } from '/@/api/business/supply/supply-api';
import { expenseLinks, financeApi, type Kind, type Reference } from '/@/api/business/finance/finance-api';
import { stockMonthApi } from '/@/api/business/stock/month-api';
import { incomingApi } from '/@/api/business/stock/incoming/incoming-api';
import { stockMaterialMonthApi } from '/@/api/business/stock/material-month-api';
import { mpsSampleApi } from '/@/api/business/mps/sample/sample-api';
import { mpsApi } from '/@/api/business/mps/order/order-api';
import { taskApi } from '/@/api/business/tasks/tasks-api';
import { noticeApi } from '/@/api/business/notice/notice-api';
import type { Kind as NoticeKind, OptionQuery as NoticeOptionQuery } from '/@/api/business/notice/notice-model';
import { salesApi } from '/@/api/business/sales/order/order-api';
import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
import { employeeApi } from '/@/api/business/personnel/employee/employee-api';
import { teamApi } from '/@/api/business/personnel/team/team-api';
import { basicCountryApi } from '/@/api/business/basic/country/country-api';
import { basicDeliveryCategoryApi } from '/@/api/business/basic/delivery-category/delivery-category-api';
import { partnerSupplierAddressApi } from '/@/api/business/partner/supplier-address/supplier-address-api';
import { basicFreightApi } from '/@/api/business/basic/freight/freight-api';
import { basicTradeApi } from '/@/api/business/basic/trade/trade-api';
import { basicTransportApi } from '/@/api/business/basic/transport/transport-api';
import { basicBankAccountApi } from '/@/api/business/basic/bank-account/bank-account-api';
import { basicDeliveryCompanyApi } from '/@/api/business/basic/delivery-company/delivery-company-api';
import { basicDeliveryAddressApi } from '/@/api/business/basic/delivery-address/delivery-address-api';
import { basicCompanyApi } from '/@/api/business/basic/company/company-api';
import { productBrandApi } from '/@/api/business/product/brand/brand-api';
import { productColorApi } from '/@/api/business/product/color/color-api';
import { productCraftApi } from '/@/api/business/product/craft/craft-api';
import { annualApi } from '/@/api/business/annual/annual-api';
import type { Source as AnnualSource } from '/@/api/business/annual/annual-model';
import { productSizeGroupApi } from '/@/api/business/product/size-group/size-group-api';
import { productSizePartApi } from '/@/api/business/product/size-part/size-part-api';
import type { ProductSizePartOptionQueryDTO } from '/@/api/business/product/size-part/size-part-model';
import { productSuitPartApi } from '/@/api/business/product/suit-part/suit-part-api';
import { departmentApi } from '/@/api/system/department-api';
import { userApi } from '/@/api/system/user-api';
import { userGroupApi } from '/@/api/system/user-group/user-group-api';
import type { Id } from '/@/types/id';
import { planApi as workstationApi } from '/@/api/business/workstation/plan/plan-api';
import type { Source as WorkstationSource } from '/@/api/business/workstation/plan/plan-model';
import type { SelectOption } from '/@/types/select-option';
import { stockReportApi } from '/@/api/business/stock/stock-report-api';
import { warehouseRuleApi } from '/@/api/business/basic/warehouse-rule/warehouse-rule-api';
import { palletApi } from '/@/api/business/basic/pallet/pallet-api';

/** 通用下拉查询参数，不接受 URL 或请求函数。 */
export interface CommonSelectParams extends Pick<NoticeOptionQuery, 'id' | 'sourceType' | 'sourceId' | 'mpsId' | 'warehouseId'> {
  scheduleField?: 'productionId' | 'factoryId' | 'lineId';
  scheduleFactoryId?: Id;
  processSource?: ProcessSource;
  processField?: ReferenceKey;
  workstationSource?: WorkstationSource;
  workstationOwnerId?: Id;
  skillEmployeeId?: Id;
  workstationBorrowed?: boolean;
  kind?: NoticeKind;
  field?: Extract<NoticeOptionQuery['field'], 'sourceId' | 'mpsId' | 'warehouseId'>;
  repairField?: 'repairReviewId' | 'repairLineId';
  repairParent?: Id;
  inspectionSource?: string;
  tradeKind?: string;
  annualSource?: AnnualSource;
  annualParentId?: Id;
  financeKind?: Kind;
  salesField?: 'customerId' | 'skuId' | 'costMaterialId';
  financeField?: Reference;
  financePartnerId?: Id;
  financeProcessId?: Id;
  partnerType?: string;
  filter?: boolean;
  business?: string;
  keyword?: string;
  selectedId?: string;
  parentCompanyOnly?: boolean;
  includeDisabled?: boolean;
  excludeId?: Id;
  onlyEnabled?: boolean;
  groupId?: Id;
  categoryId?: Id;
  partType?: number;
  outsourceType?: number;
  handoverPoints?: number[];
  name?: string;
  orderType?: number;
  disabledFlag?: number;
  applicableOrderType?: number;
  excludeSubProcess?: boolean;
  requireMainRow?: boolean;
}

// 只有分两次读取的下拉需要在请求间复查原会话和原选中键。守卫在组件内传入，不是业务参数。
type StillCurrent = () => boolean;

async function sampleOptions(field: 'employeeId' | 'warehouseId', { keyword, selectedId }: CommonSelectParams = {}, current?: StillCurrent) {
  const { data } = await mpsSampleApi.options(field, { keyword });
  if (current && !current()) return [];
  if (!selectedId || data.some(option => option.value === selectedId)) return data;
  // 精确复核历史关联只返回一个候选，不能取代可供改选的完整搜索结果。
  const { data: selected } = await mpsSampleApi.options(field, { selectedId });
  return data.concat(selected.filter(option => option.value === selectedId));
}

/** 平铺远程候选的统一加载入口。 */
export const COMMON_SELECT_LOADER_MAP = {
  schedule: async (params?: CommonSelectParams, current?: StillCurrent) => {
    const { scheduleField: field, scheduleFactoryId, keyword, selectedId } = params ?? {};
    if (!field || (field === 'lineId' && !scheduleFactoryId)) return [];
    const api = supplyApi('Schedule');
    const { data } = await api.options(field, { keyword, parent: field === 'lineId' ? scheduleFactoryId : undefined });
    if (current && !current()) return [];
    // 从生产订单带入时，按生产明细主键单独复核，不用订单号或行号猜测。
    if (field === 'productionId' && selectedId && !data.some((row) => row.value === selectedId)) {
      const selected = await api.options(field, { parent: selectedId });
      return data.concat(selected.data.filter((row) => row.value === selectedId));
    }
    return data;
  },
  taskProduction: async ({ keyword, selectedId }: CommonSelectParams = {}, current?: StillCurrent) => {
    const { data } = await taskApi.options(keyword);
    if (current && !current()) return [];
    const options = data.map(({ id, orderNo }) => ({ value: id, label: orderNo }));
    if (selectedId && !options.some((entry) => entry.value === selectedId)) {
      const { data: selected } = await taskApi.options(undefined, selectedId);
      const match = selected.find(({ id }) => id === selectedId);
      if (match) options.push({ value: match.id, label: match.orderNo });
    }
    return options;
  },
  materialProcess: async (params?: CommonSelectParams) => {
    if (!params?.processSource || !params.processField) return [];
    const { data } = await materialProcessApi.options(params.processField, params.processSource, params.keyword);
    return data.filter((row) => row.active).map(({ value, label }) => ({ value, label }));
  },
  mpsSampleEmployee: (params?: CommonSelectParams, current?: StillCurrent) => sampleOptions('employeeId', params, current),
  mpsSampleWarehouse: (params?: CommonSelectParams, current?: StillCurrent) => sampleOptions('warehouseId', params, current),
  mpsProduction: async (params?: CommonSelectParams, current?: StillCurrent) => {
    const { keyword, selectedId } = params ?? {};
    const { data } = await mpsApi.sources(keyword);
    if (current && !current()) return [];
    const options = data.map(({ id, orderNo }) => ({ value: id, label: orderNo }));
    // 当前单据可能不在首屏，精确回显不能限制关键字检索。
    if (selectedId && !options.some((entry) => entry.value === selectedId)) {
      const { data: selected } = await mpsApi.sources(undefined, selectedId);
      const match = selected.find(({ id }) => id === selectedId);
      if (match) options.push({ value: match.id, label: match.orderNo });
    }
    return options;
  },
  notice: async (params?: CommonSelectParams) => {
    if (!params?.kind || !params.field) return [];
    const { kind, field, id, sourceType, sourceId, mpsId, warehouseId, keyword } = params;
    if (field === 'sourceId' && !sourceType) return [];
    if (field === 'mpsId' && (sourceType !== 'plan' || !sourceId)) return [];
    // id 是当前通知单，用于排除自身占用，不能用候选的 selectedId 替代。
    return (await noticeApi(kind).options({ field, id, sourceType, sourceId, mpsId, warehouseId, keyword })).data;
  },
  sampleRepair: async (params?: CommonSelectParams) => {
    if (!params?.repairParent || !params.repairField) return [];
    const { data } = await sampleApi('schedule').options(params.repairField, params.keyword, params.repairParent);
    return data.map(({ id, label }) => ({ value: id, label }));
  },
  salesOrder: async (params?: CommonSelectParams, current?: StillCurrent) => {
    if (!params?.salesField) return [];
    // 按主键回显与模糊搜索分开。直接附带主键会让替换客户或规格时始终只能选回原值。
    const { data } = await salesApi.options(params.salesField, params.keyword);
    if (current && !current()) return [];
    const options = data.map(({ id, label }) => ({ value: id, label }));
    if (params.selectedId && !options.some((item) => item.value === params.selectedId)) {
      const { data: selected } = await salesApi.options(params.salesField, undefined, params.selectedId);
      for (const { id, label } of selected) if (id === params.selectedId) options.push({ value: id, label });
    }
    return options;
  },
  finance: async (params?: CommonSelectParams) => {
    if (!params?.financeKind || !params.financeField) return [];
    const { financeKind: kind, financeField: field, financePartnerId: partner, partnerType, keyword, selectedId } = params;
    if (expenseLinks.some((key) => key === field)) {
      if (kind !== 'payableexpense' || !partner || !partnerType) return [];
      const process = field === 'processInId' ? params.financeProcessId : undefined;
      return (await financeApi(kind).options(field, partnerType, keyword, selectedId, partner, process)).data;
    }
    return (await financeApi(kind).options(field, partnerType, keyword, selectedId)).data;
  },
  stockMonthWarehouse: async (params?: CommonSelectParams) => (await stockMonthApi.warehouses(params?.keyword)).data,
  stockIncomingWarehouse: async (params?: CommonSelectParams) => (await incomingApi.queryOptions(params?.keyword)).data,
  stockMaterialMonthWarehouse: async (params?: CommonSelectParams) => (await stockMaterialMonthApi.warehouses(params?.keyword)).data,
  fabricQualitySource: async (params?: CommonSelectParams) => params?.inspectionSource
    ? (await supplyApi('FabricQuality').inspectionSources({ sourceType: params.inspectionSource, keyword: params.keyword })).data
    : (await supplyApi('FabricQuality').options('sourceId', params)).data,
  fabricQualityInspector: async (params?: CommonSelectParams) => (await supplyApi('FabricQuality').options('inspectorId', params)).data,
  accessoryQualitySource: async (params?: CommonSelectParams) => params?.inspectionSource
    ? (await supplyApi('AccessoryQuality').inspectionSources({ sourceType: params.inspectionSource, keyword: params.keyword })).data
    : (await supplyApi('AccessoryQuality').options('sourceId', params)).data,
  accessoryQualityInspector: async (params?: CommonSelectParams) => (await supplyApi('AccessoryQuality').options('inspectorId', params)).data,
  ruleWarehouse: async (params?: CommonSelectParams) => (await warehouseRuleApi.queryOptions('warehouseId', params)).data,
  palletWarehouse: async (params?: CommonSelectParams) => (await palletApi.queryOptions('warehouseId', params)).data,
  palletLocation: async (params?: CommonSelectParams) => (await palletApi.queryOptions('locationId', params)).data,
  ruleCategory: async (params?: CommonSelectParams) => (await warehouseRuleApi.queryOptions('categoryId', params)).data,
  ruleDepartment: async (params?: CommonSelectParams) => (await warehouseRuleApi.queryOptions('departmentId', params)).data,
  stockToolWarehouse: async (params?: CommonSelectParams) => (await stockReportApi('tool').warehouses(params?.keyword)).data,
  stockConsumeWarehouse: async (params?: CommonSelectParams) => (await stockReportApi('consume').warehouses(params?.keyword)).data,
  stockFinishedWarehouse: async (params?: CommonSelectParams) => (await stockReportApi('finished').warehouses(params?.keyword)).data,
  stockSummaryWarehouse: async (params?: CommonSelectParams) => (await stockReportApi('summary').warehouses(params?.keyword)).data,
  stockReportWarehouse: async (params?: CommonSelectParams) => (await stockReportApi('report').warehouses(params?.keyword)).data,
  stockWarningWarehouse: async (params?: CommonSelectParams) => (await stockReportApi('warning').warehouses(params?.keyword)).data,
  customer: async (params?: CommonSelectParams) => {
    const query: CustomerOptionQueryDTO = {};
    if (params?.parentCompanyOnly !== undefined) query.parentCompanyOnly = params.parentCompanyOnly;
    if (params?.includeDisabled !== undefined) query.includeDisabled = params.includeDisabled;
    if (params?.excludeId !== undefined) query.excludeId = params.excludeId;
    return (await customerApi.queryOptions(Object.keys(query).length ? query : undefined)).data;
  },
  annualSource: async (params?: CommonSelectParams) => {
    const source = params?.annualSource;
    if (!source || (source === 'categoryId' && !params?.annualParentId)) return [];
    const service = annualApi(source === 'planId' || source === 'designerId' ? 'allocation' : 'plan');
    return (await service.options(source, params?.keyword, params?.annualParentId)).data;
  },
  productCategory: async () => (await productCategoryApi.queryOptions()).data,
  basicCovenant: async () => (await basicCovenantApi.queryOptions()).data,
  productStandard: async () => (await productStandardApi.queryOptions()).data,
  productStyle: async () => (await productStyleApi.queryOptions()).data,
  supplySubject: async () => (await supplyApi('Subject').references()).data,
  basicCurrency: async () => (await basicCurrencyApi.queryOptions()).data,
  workstationSource: async (params?: CommonSelectParams) => {
    const source = params?.workstationSource;
    if (!source || ((source === 'EMPLOYEE' || source === 'MACHINE') && !params?.workstationOwnerId)) return [];
    return (await workstationApi.options(source, params?.keyword, params?.workstationOwnerId, params?.workstationBorrowed)).data;
  },
  personnelEmployee: async (params?: CommonSelectParams) => (await employeeApi.options(params?.keyword)).data,
  employeeOperation: async (params?: CommonSelectParams) => {
    if (!params?.skillEmployeeId) return [];
    return (await employeeApi.skillOptions(params.skillEmployeeId, params.keyword)).data;
  },
  personnelTeam: async (params?: CommonSelectParams) => (await teamApi.options(params?.keyword)).data,
  basicCountry: async () => (await basicCountryApi.queryOptions()).data,
  basicDeliveryCategory: async () => (await basicDeliveryCategoryApi.queryOptions()).data,
  deliverySupplier: async () => (await partnerSupplierAddressApi.suppliers()).data,
  freightSupplier: async () => (await basicFreightApi.suppliers()).data,
  basicTrade: async (params?: CommonSelectParams) => {
    const rows = (await basicTradeApi.queryOptions()).data;
    return params?.tradeKind ? rows.filter((row) => row.label?.startsWith(params.tradeKind + ' · ')) : rows;
  },
  basicTransport: async () => (await basicTransportApi.queryOptions()).data,
  basicBankAccount: async () => (await basicBankAccountApi.queryOptions()).data,
  basicDeliveryCompany: async () => (await basicDeliveryCompanyApi.queryOptions()).data,
  basicDeliveryAddress: async () => (await basicDeliveryAddressApi.queryOptions()).data,
  basicCompany: async () => (await basicCompanyApi.queryOptions()).data,
  productBrand: async () => (await productBrandApi.queryOptions()).data,
  productColor: async () => (await productColorApi.queryOptions()).data,
  productSizeGroup: async () => (await productSizeGroupApi.queryOptions()).data,
  productSuitPart: async () => (await productSuitPartApi.queryOptions()).data,
  productCraft: async () => (await productCraftApi.queryOptions()).data,
  productSizePart: async (params?: CommonSelectParams) => {
    const query: ProductSizePartOptionQueryDTO = {};
    if (params?.categoryId !== undefined) query.categoryId = params.categoryId;
    return (await productSizePartApi.queryOptions(Object.keys(query).length ? query : undefined)).data;
  },
  department: async (params?: CommonSelectParams) =>
    (await departmentApi.queryOptions(params?.keyword ? { keywords: params.keyword } : undefined)).data,
  processGroup: async () => (await processGroupApi.queryOptions()).data,
  dispatchJob: async ({ keyword }: CommonSelectParams = {}) => (await dispatchApi.options(keyword)).data,
  dispatchInspection: async ({ keyword }: CommonSelectParams = {}) => (await dispatchApi.inspectionOptions(keyword)).data,
  processOperation: async (params?: CommonSelectParams) => {
    const query: ProcessOperationOptionQueryDTO = {};
    if (params?.onlyEnabled !== undefined) query.onlyEnabled = params.onlyEnabled;
    if (params?.groupId !== undefined) query.groupId = params.groupId;
    if (params?.excludeId !== undefined) query.excludeId = params.excludeId;
    return (await processOperationApi.queryOptions(Object.keys(query).length ? query : undefined)).data;
  },
  processPart: async (params?: CommonSelectParams) => {
    const query: ProcessPartOptionQueryDTO = {};
    if (params?.partType !== undefined) query.partType = params.partType;
    if (params?.onlyEnabled !== undefined) query.onlyEnabled = params.onlyEnabled;
    return (await processPartApi.queryOptions(Object.keys(query).length ? query : undefined)).data;
  },
  personnelGrade: async (params?: CommonSelectParams) => (await personnelGradeApi.queryOptions(params?.keyword)).data,
  processIncoming: async (params?: CommonSelectParams) => (await processIncomingApi.queryOptions(params?.keyword)).data,
  processOutsource: async (params?: CommonSelectParams) => {
    const query: ProcessOutsourceOptionQueryDTO = {};
    if (params?.outsourceType !== undefined) query.outsourceType = params.outsourceType;
    if (params?.onlyEnabled !== undefined) query.onlyEnabled = params.onlyEnabled;
    if (params?.handoverPoints !== undefined) query.handoverPoints = params.handoverPoints;
    return (await processOutsourceApi.queryOptions(Object.keys(query).length ? query : undefined)).data;
  },
  processOutsourceFactoryType: async () => (await processOutsourceApi.queryFactoryTypeOptions()).data,
  apsNode: async (params?: CommonSelectParams) => {
    const query: ApsNodeOptionQueryDTO = {};
    const nodeName = params?.name ?? params?.keyword;
    if (nodeName) query.name = nodeName;
    if (params?.orderType !== undefined) query.orderType = params.orderType;
    if (params?.applicableOrderType !== undefined) query.applicableOrderType = params.applicableOrderType;
    if (params?.excludeSubProcess !== undefined) query.excludeSubProcess = params.excludeSubProcess;
    return (await apsNodeApi.queryOptions(Object.keys(query).length ? query : undefined)).data;
  },
  apsWorkflow: async (params?: CommonSelectParams) => {
    const query: ApsWorkflowOptionQueryDTO = {};
    const workflowName = params?.name ?? params?.keyword;
    if (workflowName) query.name = workflowName;
    if (params?.orderType !== undefined) query.orderType = params.orderType;
    if (params?.requireMainRow !== undefined) query.requireMainRow = params.requireMainRow;
    return (await apsWorkflowApi.queryOptions(Object.keys(query).length ? query : undefined)).data;
  },
  apsPeriod: async (params?: CommonSelectParams) => {
    const query: ApsPeriodOptionQueryDTO = {};
    const periodName = params?.name ?? params?.keyword;
    if (periodName) query.name = periodName;
    if (params?.orderType !== undefined) query.orderType = params.orderType;
    if (params?.onlyEnabled !== undefined) query.onlyEnabled = params.onlyEnabled;
    if (params?.disabledFlag !== undefined) query.disabledFlag = params.disabledFlag;
    return (await apsPeriodApi.queryOptions(Object.keys(query).length ? query : undefined)).data;
  },
  materialGalleryCategory: async () => (await galleryCategoryApi.queryOptions()).data,
  user: async () => (await userApi.queryOptions()).data,
  userGroup: async () => (await userGroupApi.queryOptions()).data,
} satisfies Record<string, (params?: CommonSelectParams) => Promise<SelectOption[]>>;

export type CommonSelectType = keyof typeof COMMON_SELECT_LOADER_MAP;

/** 只排除明确指定的字符串主键，保留后端顺序、标签和原始模型。 */
export function excludeOptions<T extends SelectOption>(options: T[], excludeValues: Id[] = []): T[] {
  return options.filter((option) => !excludeValues.includes(option.value as Id));
}
