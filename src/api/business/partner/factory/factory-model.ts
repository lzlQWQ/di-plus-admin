/*
 * 加工厂档案与生产线接口契约模型（与后端 PartnerFactoryVO/DTO/QueryDTO 逐字段对齐）
 *
 * @author lzl
 * @since 2026-12-23
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type {
  PartnerConfigurationVO,
  PartnerContactModel,
  PartnerExportRequestModel,
  PartnerLogQueryModel,
  PartnerLogVO,
  PartnerTargetModel,
} from '../archive/archive-model';

export type { PartnerConfigurationVO, PartnerContactModel, PartnerLogQueryModel, PartnerLogVO, PartnerTargetModel };

/** 加工厂三张基本图片展示与上传结构（与后端 FileVO 对齐） */
export interface PartnerFactoryFileVO {
  id: Id;
  fileKey?: string | null;
  fileName?: string | null;
  fileUrl?: string | null;
  fileType?: string | null;
}

/** 加工厂分页、筛选、表头过滤与排序请求参数（对齐 PartnerFactoryQueryDTO） */
export interface PartnerFactoryQueryDTO extends PageParamModel {
  keyword?: string;
  code?: string;
  name?: string;
  externalCode?: string;
  status?: number | null;
  typeId?: Id | null;
  categoryId?: Id | null;
  processId?: Id | null;
  nodeId?: Id | null;
  isGroupSchedule?: number | null;
  handoverPoint?: number | null;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 加工厂档案展示视图（所有 BigDecimal 字段严格按 string | null 建模，受控属性无查看权时省略） */
export interface PartnerFactoryVO {
  id: Id;
  /** 列表准入状态，未授权时不返回。 */
  admitted?: boolean | null;
  /** 仅详情返回，仍需复核当前操作及字段授权。 */
  codeWritable?: boolean;
  nameWritable?: boolean;
  version: number;
  extensionVersion: number;
  archiveType?: number | null;
  code?: string | null;
  externalCode?: string | null;
  name?: string | null;
  shortName?: string | null;
  typeIds?: Id[] | null;
  typeNames?: string[] | null;
  categoryIds?: Id[] | null;
  categoryNames?: string[] | null;
  email?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  contactPosition?: string | null;
  contactRemark?: string | null;
  otherContacts?: PartnerContactModel[] | null;
  address?: string | null;
  otherAddress?: string | null;
  countryRegion?: string | null;
  wechat?: string | null;
  qq?: string | null;
  creditCode?: string | null;
  fax?: string | null;
  payee?: string | null;
  covenantId?: Id | null;
  currencyId?: Id | null;
  exchangeRate?: string | null;
  orderCompanyIds?: Id[] | null;
  countryId?: Id | null;
  payCompanyId?: Id | null;
  payTypeId?: Id | null;
  covenantName?: string | null;
  currencyName?: string | null;
  countryName?: string | null;
  orderCompanyNames?: string | null;
  payCompanyName?: string | null;
  payTypeName?: string | null;
  discountRate?: string | null;
  bankName1?: string | null;
  bankAccount1?: string | null;
  bankName2?: string | null;
  bankAccount2?: string | null;
  alipayAccount?: string | null;
  taxNumber?: string | null;
  invoiceTypeId?: Id | null;
  invoiceTypeName?: string | null;
  invoiceTax?: string | null;
  taxRate?: string | null;
  isInvoice?: number | null;
  vatRegNumber?: string | null;
  trade?: string | null;
  payTaxType?: string | null;
  handoverPoint?: number | null;
  produceEfficiency?: string | null;
  scheduleCount?: number | null;
  apsIdx?: number | null;
  isAutoAps?: number | null;
  sendRefuse?: number | null;
  returnRefuse?: number | null;
  isGroupSchedule?: number | null;
  isFactorySchedule?: number | null;
  dailyQty?: number | null;
  produceUnit?: string | null;
  cpm?: string | null;
  outsourceType?: number | null;
  isMaterial?: number | null;
  certificationRequire?: string[] | null;
  qualityRequirement?: string[] | null;
  workLineQty?: number | null;
  latheOperatorQty?: number | null;
  otherStaffQty?: number | null;
  totalStaffQty?: number | null;
  pcRoleIds?: Id[] | null;
  pcRoleNames?: string[] | null;
  imageFileId1?: Id | null;
  imageFile1?: PartnerFactoryFileVO | null;
  imageFileId2?: Id | null;
  imageFile2?: PartnerFactoryFileVO | null;
  imageFileId3?: Id | null;
  imageFile3?: PartnerFactoryFileVO | null;
  extendStr1?: string | null;
  extendStr2?: string | null;
  extendStr3?: string | null;
  remark?: string | null;
  status?: number | null;
  sourceTenantId?: string | null;
  sourceId?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
  isGenCustomer?: number | null;
  customerId?: Id | null;
  customerCode?: string | null;
  customerName?: string | null;
  processIds?: Id[] | null;
  processNames?: string[] | null;
  nodeIds?: Id[] | null;
  nodeNames?: string[] | null;
}

/** 加工厂新增请求参数（对齐 PartnerFactoryAddDTO） */
export interface PartnerFactoryAddDTO {
  code?: string | null;
  externalCode?: string | null;
  name?: string | null;
  shortName?: string | null;
  typeIds?: Id[] | null;
  categoryIds?: Id[] | null;
  email?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  contactPosition?: string | null;
  contactRemark?: string | null;
  otherContacts?: PartnerContactModel[] | null;
  address?: string | null;
  otherAddress?: string | null;
  countryRegion?: string | null;
  wechat?: string | null;
  qq?: string | null;
  creditCode?: string | null;
  fax?: string | null;
  payee?: string | null;
  covenantId?: Id | null;
  currencyId?: Id | null;
  exchangeRate?: string | null;
  orderCompanyIds?: Id[] | null;
  countryId?: Id | null;
  payCompanyId?: Id | null;
  payTypeId?: Id | null;
  discountRate?: string | null;
  bankName1?: string | null;
  bankAccount1?: string | null;
  bankName2?: string | null;
  bankAccount2?: string | null;
  alipayAccount?: string | null;
  taxNumber?: string | null;
  invoiceTypeId?: Id | null;
  invoiceTax?: string | null;
  taxRate?: string | null;
  isInvoice?: number | null;
  vatRegNumber?: string | null;
  trade?: string | null;
  payTaxType?: string | null;
  handoverPoint?: number | null;
  produceEfficiency?: string | null;
  scheduleCount?: number | null;
  apsIdx?: number | null;
  isAutoAps?: number | null;
  sendRefuse?: number | null;
  returnRefuse?: number | null;
  isGroupSchedule?: number | null;
  isFactorySchedule?: number | null;
  dailyQty?: number | null;
  produceUnit?: string | null;
  cpm?: string | null;
  outsourceType?: number | null;
  isMaterial?: number | null;
  certificationRequire?: string[] | null;
  qualityRequirement?: string[] | null;
  workLineQty?: number | null;
  latheOperatorQty?: number | null;
  otherStaffQty?: number | null;
  totalStaffQty?: number | null;
  pcRoleIds?: Id[] | null;
  imageFileId1?: Id | null;
  imageFileId2?: Id | null;
  imageFileId3?: Id | null;
  extendStr1?: string | null;
  extendStr2?: string | null;
  extendStr3?: string | null;
  remark?: string | null;
  isGenCustomer?: number | null;
  processIds?: Id[] | null;
  nodeIds?: Id[] | null;
}

/** 加工厂编辑请求参数（只传定位两级版本、已修改可写字段及生产节点增删差异） */
export interface PartnerFactoryUpdateDTO extends Omit<PartnerFactoryAddDTO, 'nodeIds'> {
  id: Id;
  version: number;
  extensionVersion: number;
  addedNodeIds?: Id[] | null;
  removedNodeIds?: Id[] | null;
}

/** 加工厂批量定位参数（同时包含主档版本与加工厂扩展版本） */
export interface PartnerFactoryTargetDTO {
  id: Id;
  version: number;
  extensionVersion: number;
}

/** 加工厂专用批量动作请求参数（启停 / 快捷改备用字段1 / 移动加工类型 / 批量生成客户共用） */
export interface PartnerFactoryActionDTO {
  targets: PartnerFactoryTargetDTO[];
  status?: number;
  extendStr1?: string | null;
  typeId?: Id;
}

/** 加工厂当前页受控导出请求参数 */
export type PartnerFactoryExportDTO = PartnerExportRequestModel<PartnerFactoryQueryDTO>;

/** 加工厂 26 列 Excel 导入行数据（所有单元格保持原始字符串） */
export interface PartnerFactoryImportDTO extends Record<string, string> {
  name: string;
  code: string;
  shortName: string;
  handoverPoint: string;
  factoryType: string;
  bankName1: string;
  bankAccount1: string;
  bankName2: string;
  bankAccount2: string;
  payee: string;
  contactPhone: string;
  address: string;
  contactName: string;
  taxNumber: string;
  payType: string;
  payCompany: string;
  exchangeRate: string;
  orderCompanies: string;
  covenantName: string;
  currency: string;
  country: string;
  taxRate: string;
  invoiceTax: string;
  invoiceType: string;
  extendStr1: string;
  extendStr3: string;
}

/** 加工厂生产线展示视图（四项工时/天数/出勤率/平均效率统一为两位小数字符串契约） */
export interface PartnerFactoryLineVO {
  rowExtensions?: Record<string, string[]>;
  id: Id;
  factoryId: Id;
  version: number;
  sortOrder?: number | null;
  factoryPremises?: string | null;
  groupName?: string | null;
  peopleQty?: number | null;
  defaultWorkingHours?: string | null;
  defaultDays?: string | null;
  defaultAttendanceRate?: string | null;
  averageEfficiency?: string | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 加工厂生产线新增行参数 */
export interface PartnerFactoryLineAddRowDTO {
  rowExtensions?: Record<string, string[]>;
  sortOrder?: number | null;
  factoryPremises?: string | null;
  groupName?: string | null;
  peopleQty?: number | null;
  defaultWorkingHours?: string | null;
  defaultDays?: string | null;
  defaultAttendanceRate?: string | null;
  averageEfficiency?: string | null;
  remark?: string | null;
}

/** 加工厂生产线编辑或删除行参数 */
export interface PartnerFactoryLineUpdateRowDTO extends PartnerFactoryLineAddRowDTO {
  id?: Id;
  version?: number;
}

/** 加工厂生产线批量新增请求体 */
export interface PartnerFactoryLineAddDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: PartnerFactoryLineAddRowDTO[];
}

/** 加工厂生产线批量编辑或删除请求体 */
export interface PartnerFactoryLineUpdateDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: PartnerFactoryLineUpdateRowDTO[];
}
