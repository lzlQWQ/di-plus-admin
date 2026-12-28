/*
 * 客户档案管理端接口契约模型（严格遵循 Long->Id 与 BigDecimal->string|null 跨端序列化契约）
 *
 * @author lzl
 * @since 2026-12-23
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

/** 客户档案图片展示与上传结构（与后端 FileVO 对齐） */
export interface CustomerFileVO {
  id: Id;
  fileKey?: string | null;
  fileName?: string | null;
  fileUrl?: string | null;
  fileType?: string | null;
}

/** 客户档案页面生效配置与导入模板元信息（对齐 CustomerConfigurationVO） */
export interface CustomerConfigurationVO {
  useIntl: boolean;
  importColumns?: string[];
  importRequiredColumns?: string[];
  translationColumns?: string[];
  translationRequiredColumns?: string[];
}

/** 客户档案下拉选项查询参数（GET /admin/customer/options） */
export interface CustomerOptionQueryDTO {
  parentCompanyOnly?: boolean;
  includeDisabled?: boolean;
  excludeId?: Id;
}

/** 客户档案分页、导出与本页调序共用查询参数（对齐 CustomerArchiveQueryDTO） */
export interface CustomerArchiveQueryDTO extends PageParamModel {
  code?: string;
  name?: string;
  contactName?: string;
  contactPhone?: string;
  address?: string;
  salesmanUserId?: Id;
  customerGrade?: string;
  status?: number;
  checkState?: number;
  financeState?: number;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 客户档案乐观锁定位参数 */
export interface CustomerTargetDTO {
  id: Id;
  version: number;
}

/** 客户档案批量启停与两级审核动作请求体（按端点仅携带专属动作字段） */
export interface CustomerActionDTO {
  targets: CustomerTargetDTO[];
  status?: number;
  approved?: boolean;
}

/** 客户档案列表上下移方向枚举（跨端统一大写 UP / DOWN） */
export type CustomerOrderDirection = 'UP' | 'DOWN';

/** 客户档案列表本页相邻行上移/下移请求体（对齐 CustomerOrderDTO） */
export interface CustomerOrderDTO {
  currentTarget: CustomerTargetDTO;
  adjacentTarget: CustomerTargetDTO;
  direction: CustomerOrderDirection;
  query: CustomerArchiveQueryDTO;
}

/** 收货明细继承客户范围，地址和默认标记分别授权。 */
export interface CustomerShippingRow {
  id?: Id;
  shippingAddress?: string;
  preferred?: boolean;
  rowExtensions?: Record<string, string[]>;
}

/** 客户档案受控输出视图模型（受字段权限裁剪，全部受控业务属性可选，BigDecimal 为 string | null） */
export interface CustomerArchiveVO {
  id: Id;
  version: number;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  historicalName?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  shortName?: string | null;
  sortOrder?: number | null;
  isParentCompany?: number | null;
  countryId?: Id | null;
  defaultCurrencyId?: Id | null;
  voucherSubjectId?: Id | null;
  parentCompanyId?: Id | null;
  warehouseId?: Id | null;
  countryName?: string | null;
  defaultCurrencyName?: string | null;
  voucherSubjectName?: string | null;
  parentCompanyCode?: string | null;
  parentCompanyName?: string | null;
  warehouseCode?: string;
  warehouseName?: string;
  warehouseEnabled?: boolean;
  delayDays?: number | null;
  salesmanUserId?: Id | null;
  salesmanName?: string | null;
  salesmanDepartmentId?: Id | null;
  salesmanDepartmentName?: string | null;
  teamDepartmentId?: Id | null;
  teamDepartmentName?: string | null;
  brandIds?: Id[] | null;
  brandNames?: string[] | null;
  disabledBrandIds?: Id[] | null;
  mainCategories?: string[] | null;
  addresses?: CustomerShippingRow[] | null;
  creditLimit?: string | null;
  customerGrade?: string | null;
  payType?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  email?: string | null;
  address?: string | null;
  englishAddress?: string | null;
  deliveryAddress?: string | null;
  orderColor?: string | null;
  preOrderColor?: string | null;
  taxRate?: string | null;
  fabricWasteRate?: string | null;
  accessoryWasteRate?: string | null;
  receivableRate?: string | null;
  receivableDays?: number | null;
  discountRate?: string | null;
  isSingleCode?: number | null;
  bankCode?: string | null;
  boxLength?: string | null;
  boxWidth?: string | null;
  boxHeight?: string | null;
  invoiceName?: string | null;
  taxpayerIdNo?: string | null;
  invoiceBank?: string | null;
  invoiceAccount?: string | null;
  customerType?: string | null;
  freightPaymentType?: string | null;
  receiveType?: string | null;
  isSubGenMps?: number | null;
  priceType?: string | null;
  tradeMode?: string | null;
  orderTypePreference?: string | null;
  entCustomerCode?: string | null;
  taxNumber?: string | null;
  registrationNumber?: string | null;
  isFactoryAudit?: number | null;
  registrationAddress?: string | null;
  creditInsuranceName?: string | null;
  creditRatingRemark?: string | null;
  isUseRfid?: number | null;
  isSelfFactory?: number | null;
  mainSalesChannels?: string | null;
  customsRegistrationNo?: string | null;
  testRequirements?: string | null;
  deliveryType?: string | null;
  priceTier?: string | null;
  quantityTier?: string | null;
  profileCode?: string | null;
  factoryCertificationRequire?: string[] | null;
  creditInsuranceStatus?: string | null;
  intlTradePayMethod?: string | null;
  inspectionRequirements?: string | null;
  profitUp?: string | null;
  profitDown?: string | null;
  workshopOffline?: number | null;
  imageFileId1?: Id | null;
  imageFile1?: CustomerFileVO | null;
  imageFileId2?: Id | null;
  imageFile2?: CustomerFileVO | null;
  remark?: string | null;
  isFactoryGenCustomer?: number | null;
  factoryId?: Id | null;
  factoryCode?: string | null;
  factoryName?: string | null;
  sourceTenantId?: string | null;
  sourceId?: string | null;
  status?: number | null;
  checkState?: number | null;
  checkBy?: Id | null;
  checkByName?: string | null;
  checkTime?: string | null;
  financeState?: number | null;
  financeBy?: Id | null;
  financeName?: string | null;
  financeTime?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 客户档案新建请求体（仅含人工可维护开放字段，不传只读/状态/审核/暂缓字段） */
export interface CustomerArchiveAddDTO {
  mainCategories?: string[];
  addresses?: CustomerShippingRow[];
  /** 仅本次保存勾选时提交。 */
  createWarehouse?: boolean;
  code?: string | null;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  shortName?: string | null;
  sortOrder?: number | null;
  isParentCompany?: number | null;
  countryId?: Id | null;
  defaultCurrencyId?: Id | null;
  voucherSubjectId?: Id | null;
  parentCompanyId?: Id | null;
  warehouseId?: Id | null;
  delayDays?: number | null;
  salesmanUserId?: Id | null;
  teamDepartmentId?: Id | null;
  brandIds?: Id[] | null;
  creditLimit?: string | null;
  customerGrade?: string | null;
  payType?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  email?: string | null;
  address?: string | null;
  englishAddress?: string | null;
  deliveryAddress?: string | null;
  orderColor?: string | null;
  preOrderColor?: string | null;
  taxRate?: string | null;
  fabricWasteRate?: string | null;
  accessoryWasteRate?: string | null;
  receivableRate?: string | null;
  receivableDays?: number | null;
  discountRate?: string | null;
  isSingleCode?: number | null;
  bankCode?: string | null;
  boxLength?: string | null;
  boxWidth?: string | null;
  boxHeight?: string | null;
  invoiceName?: string | null;
  taxpayerIdNo?: string | null;
  invoiceBank?: string | null;
  invoiceAccount?: string | null;
  customerType?: string | null;
  freightPaymentType?: string | null;
  receiveType?: string | null;
  isSubGenMps?: number | null;
  priceType?: string | null;
  tradeMode?: string | null;
  orderTypePreference?: string | null;
  entCustomerCode?: string | null;
  taxNumber?: string | null;
  registrationNumber?: string | null;
  isFactoryAudit?: number | null;
  registrationAddress?: string | null;
  creditInsuranceName?: string | null;
  creditRatingRemark?: string | null;
  isUseRfid?: number | null;
  isSelfFactory?: number | null;
  mainSalesChannels?: string | null;
  customsRegistrationNo?: string | null;
  testRequirements?: string | null;
  deliveryType?: string | null;
  priceTier?: string | null;
  quantityTier?: string | null;
  factoryCertificationRequire?: string[] | null;
  creditInsuranceStatus?: string | null;
  intlTradePayMethod?: string | null;
  inspectionRequirements?: string | null;
  profitUp?: string | null;
  profitDown?: string | null;
  workshopOffline?: number | null;
  imageFileId1?: Id | null;
  imageFileId2?: Id | null;
  remark?: string | null;
}

/** 客户档案编辑请求体（仅传定位与实际变化的授权可改字段） */
export interface CustomerArchiveUpdateDTO extends CustomerArchiveAddDTO {
  id: Id;
  version: number;
}

/** 客户档案普通导入行模型（全字符串原文） */
export interface CustomerImportDTO extends Record<string, string> {
  code: string;
  shortName: string;
  salesmanName: string;
  name: string;
  contactName: string;
  delayDays: string;
  contactPhone: string;
  address: string;
  parentCompanyName: string;
  creditLimit: string;
  brandNames: string;
  customerGrade: string;
  payType: string;
  email: string;
  englishAddress: string;
  remark: string;
  taxRate: string;
  fabricWasteRate: string;
  accessoryWasteRate: string;
  receivableRate: string;
  receivableDays: string;
  isSubGenMps: string;
  countryName: string;
  defaultCurrencyName: string;
  warehouseName: string;
  voucherSubjectName: string;
  mainCategories: string;
  shippingAddress: string;
  shippingPreferred: string;
}

/** 客户档案 6 列多语言导入行模型（全字符串原文） */
export interface CustomerTranslationImportDTO extends Record<string, string> {
  code: string;
  name: string;
  nameTw: string;
  nameEn: string;
  nameVi: string;
  nameJa: string;
}

/** 客户档案变更记录分页查询参数 */
export interface CustomerLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 客户档案受控操作变更摘要日志视图（逐字段对齐后端 CustomerLogVO，不含前后快照或敏感原值） */
export interface CustomerLogVO {
  id: Id;
  targetDataId: Id;
  businessType: number;
  changeAction?: number | null;
  sourceType?: number | null;
  occurTime?: string | null;
  createTime?: string | null;
  operation?: string | null;
  changeSummary?: string | null;
  operatorUserId?: Id | null;
  operatorUserName?: string | null;
}

/** 判断客户档案是否为外部跨企业下发只读记录 */
export function isExternalCustomer(row?: Pick<CustomerArchiveVO, 'sourceTenantId'> | null): boolean {
  return Boolean(row?.sourceTenantId && row.sourceTenantId.trim());
}
