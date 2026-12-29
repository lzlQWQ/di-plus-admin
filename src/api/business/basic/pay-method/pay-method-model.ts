import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

export interface PaymentQuery extends PageParamModel {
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
