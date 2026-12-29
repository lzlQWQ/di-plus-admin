import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

export interface PaymentQuery extends PageParamModel {
  accountId?: Id;
  keyword?: string;
  categoryIds?: Id[];
  extensionFilter?: string;
}
export interface Position {
  id: Id;
  version: number;
}
export interface PaymentInput {
  code?: string;
  name?: string;
  purposeType?: number;
  businessType?: string;
  includeCurrent?: boolean;
  enabled?: boolean;
  category?: boolean;
  parentId?: Id | null;
  sortOrder?: number;
  ncCode?: string;
  ncName?: string;
  supplier?: boolean;
  archiveId?: Id;
  accountId?: Id;
  accountVersion?: number;
  receivingBank?: string;
  bankName?: string;
  bankCode?: string;
  bankNumber?: string;
  status?: number;
  accountType?: number;
  swiftCode?: string;
  taxpayerNumber?: string;
  address?: string;
  phone?: string;
  invoiceType?: string;
  invoiceTaxRate?: string;
  actualTaxRate?: string;
  payee?: string;
  bankAccount?: string;
  imageId?: Id;
  remark?: string;
  extensions?: Record<string, string[]>;
}
export interface PaymentRow extends PaymentInput, Position {
  autoCode?: boolean;
  parentName?: string;
  systemPreset?: boolean;
  number?: string;
  archiveName?: string;
  image?: UploadPreviewFile;
  sourceVersion?: number;
  beforeReceivingBank?: string;
  beforeBankName?: string;
  beforeBankCode?: string;
  beforeBankNumber?: string;
  beforeStatus?: number;
  beforeAccountType?: number;
  beforeSwiftCode?: string;
  beforeTaxpayerNumber?: string;
  beforeAddress?: string;
  beforePhone?: string;
  beforeInvoiceType?: string;
  beforeInvoiceTaxRate?: string;
  beforeActualTaxRate?: string;
  beforePayee?: string;
  beforeBankAccount?: string;
  approved?: boolean;
  approvedName?: string;
  approvedTime?: string;
  createByName?: string;
  createTime?: string;
  updateByName?: string;
  updateTime?: string;
}
