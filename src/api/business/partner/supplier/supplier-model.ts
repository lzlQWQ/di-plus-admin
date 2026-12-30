/*
 * 往来单位供应商档案管理端数据模型（严格遵循 Long->Id 与 BigDecimal->string|number|null 跨端契约）
 *
 * @author lzl
 * @since 2026-12-23
 */
import type { Id } from '/@/types/id';
import type { PARTNER_SUPPLIER_EXTERNAL_MODE_ENUM } from '/@/constants/business/partner/supplier/supplier-const';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type {
  PartnerConfigurationVO,
  PartnerContactModel,
  PartnerExportRequestModel,
  PartnerLogQueryModel,
  PartnerLogVO,
  PartnerTargetModel,
} from '/@/api/business/partner/archive/archive-model';

export type { PartnerConfigurationVO, PartnerContactModel, PartnerLogQueryModel, PartnerLogVO };

/** 后端 BigDecimal 字段在跨端 JSON 响应中的统一兼容类型 */
export type DecimalFieldValue = string | number | null;

/** 供应商双版本定位项（主表版本 + 扩展表版本） */
export interface PartnerSupplierTargetModel extends PartnerTargetModel {
  extensionVersion: number;
}

/** 供应商分页、调序与多语言导出共用查询参数 */
export interface PartnerSupplierQueryModel extends PageParamModel {
  keyword?: string;
  categoryId?: Id;
  supplierType?: number;
  supplierCategory?: string;
  status?: number;
  checkState?: number;
  financeState?: number;
  filesState?: number;
}

export interface ExternalSupplierState {
  /** 表示档案由外部引入，不作为基本资料的写入限制。 */
  externalManaged?: boolean;
  /** 仅具有 partnerSupplier.status 查看权时可见。 */
  externalMode?: keyof typeof PARTNER_SUPPLIER_EXTERNAL_MODE_ENUM | null;
}

/** 供应商受控输出视图模型（受字段权限裁剪，业务字段均为可选） */
export interface PartnerSupplierVO extends ExternalSupplierState {
  id: Id;
  /** 列表准入状态，未授权时不返回。 */
  admitted?: boolean | null;
  /** 详情按本次登录人员及操作返回编辑能力，不可作为审核或准入状态展示。 */
  basicWritable?: boolean;
  codeWritable?: boolean;
  supplierTypeWritable?: boolean;
  supplierTypeChangeAllowed?: boolean;
  payTypeWritable?: boolean;
  attachmentWritable?: boolean;
  version: number;
  extensionVersion: number;
  archiveType?: number | null;
  code?: string | null;
  externalCode?: string | null;
  name?: string | null;
  shortName?: string | null;
  supplierType?: number | null;
  supplierCategory?: string | null;
  categoryIds?: Id[] | null;
  categoryNames?: string[] | null;
  sortOrder?: number | null;
  nameTw?: string | null;
  nameEn?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  email?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  contactPosition?: string | null;
  contactRemark?: string | null;
  otherContacts?: PartnerContactModel[] | null;
  address?: string | null;
  otherAddress?: string | null;
  wechat?: string | null;
  qq?: string | null;
  creditCode?: string | null;
  fax?: string | null;
  purchasePeriod?: DecimalFieldValue;
  deliveryType?: string | null;
  deliveryCycle?: string | null;
  minimumOrderQuantity?: string | null;
  placeOrigin?: string | null;
  isSpecified?: number | null;
  isProviderBarcode?: number | null;
  bindType?: number | null;
  payee?: string | null;
  bankName1?: string | null;
  bankCode?: string | null;
  bankNumber?: string | null;
  bankAccount1?: string | null;
  bankAccount2?: string | null;
  alipayAccount?: string | null;
  payUnit?: string | null;
  covenantId?: Id | null;
  voucherSubjectId?: Id | null;
  currencyId?: Id | null;
  exchangeRate?: string | null;
  orderCompanyIds?: Id[] | null;
  countryId?: Id | null;
  payTypeId?: Id | null;
  covenantName?: string | null;
  voucherSubjectName?: string | null;
  currencyName?: string | null;
  countryName?: string | null;
  orderCompanyNames?: string | null;
  payTypeName?: string | null;
  discountRate?: DecimalFieldValue;
  invoiceTypeId?: Id | null;
  invoiceTypeName?: string | null;
  invoiceTax?: DecimalFieldValue;
  isInvoice?: number | null;
  taxRate?: DecimalFieldValue;
  enterpriseTaxNumber?: string | null;
  taxpayerNumber?: string | null;
  vatRegNumber?: string | null;
  trade?: string | null;
  payTaxType?: string | null;
  taxCreditEvaluation?: string | null;
  cspVsPsConsistency?: number | null;
  isSpecify?: string | null;
  developmentCapability?: string | null;
  cooperationDegree?: string | null;
  qualityGrade?: string[] | null;
  priceTier?: string[] | null;
  score?: DecimalFieldValue;
  grade?: string | null;
  imageFileId1?: Id | null;
  imageFileKey1?: string | null;
  imageFileName1?: string | null;
  imageFileId2?: Id | null;
  imageFileKey2?: string | null;
  imageFileName2?: string | null;
  imageFileId3?: Id | null;
  imageFileKey3?: string | null;
  imageFileName3?: string | null;
  attachmentFileId?: Id | null;
  attachmentFileKey?: string | null;
  attachmentFileName?: string | null;
  pcRoleIds?: Id[] | null;
  pcRoleNames?: string[] | null;
  extendStr1?: string | null;
  extendStr2?: string | null;
  extendStr3?: string | null;
  remark?: string | null;
  status?: number | null;
  erpId?: string | null;
  erpSubsidiaryId?: string | null;
  sourceTenantId?: string | null;
  sourceId?: string | null;
  checkState?: number | null;
  checkBy?: Id | null;
  checkByName?: string | null;
  checkTime?: string | null;
  financeState?: number | null;
  financeName?: string | null;
  financeTime?: string | null;
  filesState?: number | null;
  filesName?: string | null;
  filesTime?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 新增供应商请求体（不提交启停状态、审核结果或外部来源） */
export interface PartnerSupplierAddDTO {
  code?: string | null;
  externalCode?: string | null;
  name?: string | null;
  shortName?: string | null;
  supplierType?: number | null;
  supplierCategory?: string | null;
  categoryIds?: Id[] | null;
  sortOrder?: number | null;
  nameTw?: string | null;
  nameEn?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  email?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  contactPosition?: string | null;
  contactRemark?: string | null;
  otherContacts?: PartnerContactModel[] | null;
  address?: string | null;
  otherAddress?: string | null;
  wechat?: string | null;
  qq?: string | null;
  creditCode?: string | null;
  fax?: string | null;
  purchasePeriod?: DecimalFieldValue;
  deliveryType?: string | null;
  deliveryCycle?: string | null;
  minimumOrderQuantity?: string | null;
  placeOrigin?: string | null;
  isSpecified?: number | null;
  isProviderBarcode?: number | null;
  bindType?: number | null;
  payee?: string | null;
  bankName1?: string | null;
  bankCode?: string | null;
  bankNumber?: string | null;
  bankAccount1?: string | null;
  bankAccount2?: string | null;
  alipayAccount?: string | null;
  payUnit?: string | null;
  covenantId?: Id | null;
  voucherSubjectId?: Id | null;
  currencyId?: Id | null;
  exchangeRate?: string | null;
  orderCompanyIds?: Id[] | null;
  countryId?: Id | null;
  payTypeId?: Id | null;
  discountRate?: DecimalFieldValue;
  invoiceTypeId?: Id | null;
  invoiceTax?: DecimalFieldValue;
  isInvoice?: number | null;
  taxRate?: DecimalFieldValue;
  enterpriseTaxNumber?: string | null;
  taxpayerNumber?: string | null;
  vatRegNumber?: string | null;
  trade?: string | null;
  payTaxType?: string | null;
  taxCreditEvaluation?: string | null;
  cspVsPsConsistency?: number | null;
  isSpecify?: string | null;
  developmentCapability?: string | null;
  cooperationDegree?: string | null;
  qualityGrade?: string[] | null;
  priceTier?: string[] | null;
  score?: DecimalFieldValue;
  grade?: string | null;
  imageFileId1?: Id | null;
  imageFileId2?: Id | null;
  imageFileId3?: Id | null;
  attachmentFileId?: Id | null;
  pcRoleIds?: Id[] | null;
  extendStr1?: string | null;
  extendStr2?: string | null;
  extendStr3?: string | null;
  remark?: string | null;
}

/** 编辑供应商差异请求体 */
export interface PartnerSupplierUpdateDTO extends Partial<PartnerSupplierAddDTO> {
  id: Id;
  version: number;
  extensionVersion: number;
}

/** 供应商启停、修改备用字段1、调序及三类审核请求体 */
export interface PartnerSupplierActionDTO {
  targets?: PartnerSupplierTargetModel[];
  status?: number;
  extendStr1?: string | null;
  approved?: boolean;
  id?: Id;
  version?: number;
  extensionVersion?: number;
  adjacentId?: Id;
  adjacentVersion?: number;
  adjacentExtensionVersion?: number;
  direction?: 'up' | 'down';
  query?: PartnerSupplierQueryModel;
}

/** 供应商当前页受控导出请求体 */
export type PartnerSupplierExportDTO = PartnerExportRequestModel<PartnerSupplierQueryModel>;

/** 供应商付款方式明细视图模型 */
export interface PartnerSupplierPayTypeVO {
  rowExtensions?: Record<string, string[]>;
  id: Id;
  supplierId: Id;
  version: number;
  sortOrder?: number | null;
  name?: string | null;
  isDefault?: number | null;
  remark?: string | null;
  createTime?: string | null;
  updateTime?: string | null;
}

/** 付款方式明细单行写入载体 */
export interface PartnerSupplierPayTypeRowDTO {
  rowExtensions?: Record<string, string[]>;
  id?: Id;
  version?: number;
  sortOrder?: number | null;
  name?: string | null;
  isDefault?: number | null;
  remark?: string | null;
}

/** 付款方式明细新增或保存请求体 */
export interface PartnerSupplierPayTypeSaveDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: PartnerSupplierPayTypeRowDTO[];
}

/** 付款方式明细逻辑删除请求体（仅定位字段） */
export interface PartnerSupplierPayTypeDeleteDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: Array<{ id: Id; version: number }>;
}

/** 供应商附件列表视图模型（仅 fileType = 2） */
export interface PartnerSupplierAttachmentVO {
  rowExtensions?: Record<string, string[]>;
  id: Id;
  supplierId: Id;
  fileType: number;
  version: number;
  sortOrder?: number | null;
  name?: string | null;
  fileId?: Id | null;
  fileName?: string | null;
  fileKey?: string | null;
  isErect?: number | null;
  remark?: string | null;
  uploadBy?: Id | null;
  uploadName?: string | null;
  uploadTime?: string | null;
  sourceId?: string | null;
  createTime?: string | null;
  updateTime?: string | null;
}

/** 供应商附件列表单行写入载体 */
export interface PartnerSupplierAttachmentRowDTO {
  rowExtensions?: Record<string, string[]>;
  id?: Id;
  version?: number;
  sortOrder?: number | null;
  name?: string | null;
  fileId?: Id | null;
  isErect?: number | null;
  remark?: string | null;
}

/** 供应商附件列表新增或保存请求体 */
export interface PartnerSupplierAttachmentSaveDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: PartnerSupplierAttachmentRowDTO[];
}

/** 供应商附件列表逻辑删除请求体（仅定位字段） */
export interface PartnerSupplierAttachmentDeleteDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: Array<{ id: Id; version: number }>;
}

/** 供应商普通 31 列导入原始行模型（严格对齐后端 PartnerSupplierImporter 顺序） */
export interface PartnerSupplierImportRow extends Record<string, string> {
  supplierType: string;
  name: string;
  code: string;
  shortName: string;
  bankName1: string;
  bankAccount1: string;
  payee: string;
  contactPhone: string;
  address: string;
  remark: string;
  supplierCategory: string;
  firstCategoryName: string;
  firstCategoryCode: string;
  secondCategoryName: string;
  secondCategoryCode: string;
  thirdCategoryName: string;
  thirdCategoryCode: string;
  contactName: string;
  exchangeRate: string;
  orderCompanies: string;
  covenantName: string;
  voucherSubjectName: string;
  currency: string;
  country: string;
  taxRate: string;
  payType: string;
  invoiceTax: string;
  enterpriseTaxNumber: string;
  invoiceType: string;
  extendStr1: string;
  deliveryType: string;
}

/** 供应商多语言 6 列导入原始行模型（严格对齐后端 PartnerTranslationImporter 顺序） */
export interface PartnerTranslationImportRow extends Record<string, string> {
  code: string;
  name: string;
  nameTw: string;
  nameEn: string;
  nameVi: string;
  nameJa: string;
}

/** 仅用于标明资料来源，本地修改权沿用原业务权限。 */
export function isExternalSupplier(row?: (ExternalSupplierState & Pick<PartnerSupplierVO, 'sourceTenantId' | 'sourceId'>) | null): boolean {
  if (!row) return false;
  return Boolean(row.externalManaged || row.externalMode || (row.sourceTenantId ?? '').trim() || (row.sourceId ?? '').trim());
}

/** 启用及供货业务核对核准范围。调用方须先核验启停状态查看权。 */
export function externalActivationIssue(row: ExternalSupplierState): string {
  switch (row.externalMode) {
    case 'MATERIAL':
    case 'PURCHASE':
      return '';
    case 'DISPLAY':
      return '尚未核准供货';
    case 'SUSPENDED':
      return '已暂停供货';
    case 'REVOKED':
      return '已撤回供货';
    default:
      return row.externalManaged || row.externalMode ? '供货核准范围不可用' : '';
  }
}

export function externalSupplierNotice(row: ExternalSupplierState, canViewStatus: boolean): string {
  if (!isExternalSupplier(row)) return '';
  const source = '外部引入的供应商，修改资料后保留来源关联。';
  switch (canViewStatus && row.externalMode) {
    case 'DISPLAY':
      return source + '尚未核准供货，暂不可启用、关联物料或采购。';
    case 'MATERIAL':
      return source + '核准范围为面辅料，暂不可采购。';
    case 'PURCHASE':
      return source + '已核准采购，采购仍需符合本地业务规则。';
    case 'SUSPENDED':
      return source + '已暂停供货，暂不可启用。';
    case 'REVOKED':
      return source + '已撤回供货，暂不可启用。';
    default:
      return source;
  }
}
