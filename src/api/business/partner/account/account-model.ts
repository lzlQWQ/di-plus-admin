/*
 * 往来单位收款账户接口模型定义
 *
 * @author lzl
 * @since 2026-12-23
 */
import type { Id } from '/@/types/id';

/** 往来单位收款账户展示视图。受控字段无查看权时服务端省略对应键。 */
export interface PartnerAccountVO {
  id: Id;
  archiveId: Id;
  version: number;
  payee?: string | null;
  bankId?: Id | null;
  bankName?: string | null;
  bankCode?: string | null;
  bankNumber?: string | null;
  bankAccount?: string | null;
  accountType?: number | null;
  status?: number | null;
  taxpayerNumber?: string | null;
  address?: string | null;
  phone?: string | null;
  receivingBank?: string | null;
  invoiceType?: string | null;
  invoiceTaxRate?: string | null;
  actualTaxRate?: string | null;
  swiftCode?: string | null;
  remark?: string | null;
  erpId?: string | null;
  sourceTenantId?: string | null;
  sourceId?: string | null;
  externalSync?: number | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 收款账户单行新增或差异编辑负载 */
export interface PartnerAccountRowInput {
  id?: Id;
  version?: number;
  payee?: string | null;
  bankId?: Id | null;
  bankName?: string | null;
  bankCode?: string | null;
  bankNumber?: string | null;
  bankAccount?: string | null;
  accountType?: number | null;
  status?: number | null;
  taxpayerNumber?: string | null;
  address?: string | null;
  phone?: string | null;
  receivingBank?: string | null;
  invoiceType?: string | null;
  invoiceTaxRate?: string | null;
  actualTaxRate?: string | null;
  swiftCode?: string | null;
  remark?: string | null;
}

/** 收款账户删除与启停目标定位项 */
export interface PartnerAccountTargetRow {
  id: Id;
  version: number;
}

/** 收款账户批量新增请求体 */
export interface PartnerAccountAddDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: PartnerAccountRowInput[];
}

/** 收款账户批量保存（编辑或混合新增）请求体 */
export interface PartnerAccountUpdateDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: PartnerAccountRowInput[];
}

/** 收款账户批量删除请求体 */
export interface PartnerAccountDeleteDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  rows: PartnerAccountTargetRow[];
}

/** 收款账户批量启停请求体 */
export interface PartnerAccountStatusDTO {
  archiveId: Id;
  version: number;
  extensionVersion: number;
  status: number;
  rows: PartnerAccountTargetRow[];
}

/** 供应商基本资料单选本档收款账户带回结果（仅带回开户银行名称，不带账号） */
export interface PartnerAccountBankNamePickResult {
  bankName: string;
}
