import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { SRM_PROFILE_ACTION_ENUM, SRM_PROFILE_STATUS_ENUM, SRM_PROFILE_STAGE_ENUM } from '/@/constants/business/srm/profile/profile-const';
import type { ExternalSupplierState } from '/@/api/business/partner/supplier/supplier-model';

export type ArchiveType = 1 | 2;
export type Action = keyof typeof SRM_PROFILE_ACTION_ENUM;
export type Decision = 'APPROVED' | 'REJECTED' | 'RETURNED';
export interface ProfileQuery extends PageParamModel {
  archiveType: ArchiveType;
  archiveId?: Id;
  keyword?: string;
  creditCode?: string;
  invoiceAbility?: string;
  status?: number | string;
  admitted?: boolean;
  mine?: boolean;
  extensionFilter?: string;
}
export const archiveLabels = {
  code: '档案编码',
  name: '全称',
  shortName: '简称',
  creditCode: '统一社会信用代码',
  email: '邮箱',
  contactName: '联系人',
  contactPhone: '联系电话',
  address: '地址',
  wechat: '微信',
  remark: '备注',
};
export const profileLabels = {
  supplyType: '供货类型',
  processType: '加工类型',
  processCraft: '加工工艺',
  enterpriseTaxNumber: '企业税号',
  website: '联系网址',
  invoiceAbility: '开票能力',
  invoiceKind: '发票类型',
  invoiceRate: '票面税率（%）',
  actualRate: '实收税点（%）',
  licenseFileId: '营业执照',
  invoiceFileId: '可开票确认截图',
  development: '开发说明',
  sourceProcess: '来源流程',
  externalId: '外部 ID',
  introducerId: '引入人',
  ownerId: '默认维护人',
};
export const fieldLabels = { ...archiveLabels, ...profileLabels };
export type Field = keyof typeof fieldLabels;
export type Fields = Partial<Record<Field, string | null>>;
interface Common {
  id: Id;
  archiveType: ArchiveType;
  version: number;
  extensions?: Values;
  createTime?: string;
  updateTime?: string;
  createByName?: string;
  updateByName?: string;
}
export interface Profile extends Common, Fields, ExternalSupplierState {
  archiveId: Id;
  archiveVersion: number;
  changeRestriction?: string;
  supplyTypeRestriction?: string;
  status?: number;
  admitted?: boolean;
  exited?: boolean;
  relationCount?: number;
  transitCount?: number;
  openPayableCount?: number;
  pendingChangeCount?: number;
  categoryIds?: Id[];
  categoryPaths?: string[];
  /** 详情读取时的全部组合版本，包含已解除组合。 */
  categoryVersions?: Record<Id, number>;
  primaryCategoryId?: Id;
  primaryCategoryPath?: string;
  licenseFile?: UploadPreviewFile;
  invoiceFile?: UploadPreviewFile;
  ownerName?: string;
  introducerName?: string;
}
export interface Application extends Common {
  archiveId?: Id;
  number?: string;
  action?: Action;
  status?: keyof typeof SRM_PROFILE_STATUS_ENUM;
  stage?: keyof typeof SRM_PROFILE_STAGE_ENUM;
  supplyDirectorCount?: number;
  pendingSupplyDirectorCount?: number;
  reason?: string;
  opinion?: string;
  attachmentId?: Id;
  attachment?: UploadPreviewFile;
  approverName?: string;
  canDecide?: boolean;
  canWithdraw?: boolean;
  previous?: Profile;
  proposed?: Profile;
}
export interface ApplicationDTO extends Fields {
  archiveType: ArchiveType;
  action: Action;
  archiveId?: Id;
  archiveVersion?: number;
  version?: number;
  reason: string;
  attachmentId?: Id;
  categoryIds?: Id[];
  primaryCategoryId?: Id;
  categoryVersions?: Record<Id, number>;
  profileExtensions?: Values;
  extensions?: Values;
}

/** 仅多人会签时显示待签人数，缺少计数不推测已签或待签。 */
export function supplySignProgress(row: Application) {
  const total = row.supplyDirectorCount;
  const pending = row.pendingSupplyDirectorCount;
  if (row.stage !== 'DIRECTOR1' || !total || total <= 1 || pending == null || pending < 0 || pending > total) return '';
  return `待签 ${pending} / 共 ${total}`;
}

export function profilePatch(current: Fields, initial: Fields, editable: (field: Field) => boolean): Fields {
  const patch: Fields = {};
  for (const field of Object.keys(fieldLabels) as Field[]) {
    if (!editable(field)) continue;
    const value = current[field]?.trim() || null;
    if (value !== (initial[field]?.trim() || null)) patch[field] = value;
  }
  return patch;
}

export function checkedWebsite(source?: string | null) {
  if (!source || !/^https?:\/\//i.test(source.trim())) return;
  try {
    const url = new URL(source);
    if (!url.username && !url.password && url.hostname) return url;
  } catch {
    return;
  }
}

export function supplierCodeIssue(code?: string | null) {
  if (code && (code.trim() !== code || /[/*?~]/.test(code) || Array.from(code).length > 60)) return '编码限 60 个字符，不得含首尾空白、/、*、? 或 ~';
}
export function admissionIssue(code: string | undefined | null, categoryIds: Id[], primary?: Id) {
  const issue = supplierCodeIssue(code);
  if (issue) return issue;
  if (!categoryIds.length || new Set(categoryIds).size !== categoryIds.length) return '请至少选择一个供货分类，不能重复';
  if (!primary || !categoryIds.includes(primary)) return '请从已选分类中指定一个主要分类';
}
