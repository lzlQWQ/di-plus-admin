import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Kind = 'fabric' | 'accessory';
export type Source = 'plan' | 'process' | 'material' | 'stock' | 'style';
export type IssueAction = 'split' | 'undoSplit' | 'autoIssue' | 'forceOut' | 'forceReview' | 'undoForce' | 'countResidue';
export type Action = IssueAction | 'autoAllot' | 'approve' | 'unapprove' | 'allocate' | 'release' | 'transfer' | 'void' | 'delete';
export interface IssuePlan {
  splitLineId?: Id;
  splitQuantity?: string;
  planDate?: string | null;
  forceReason?: string;
  residues?: { lotId: Id; quantity: string }[];
}
export type LotTag = 'dyeLot' | 'caseCode' | 'groupCode' | 'rollCode' | 'frameCode' | 'scanCode';
type LotTags = Partial<Record<LotTag, string>>;
export type Reference = 'sourceId' | 'mpsId' | 'warehouseId' | 'demand' | 'lotId';
export type NoticeImport = Record<string, string>;

interface Material {
  materialId?: Id;
  materialIdLabel?: string;
  spec?: string;
  color?: string;
  unit?: string;
  remaining?: string;
}
export interface NoticeOption extends Material {
  value: string;
  label: string;
}
export interface Line extends Material {
  id?: Id;
  demand?: string;
  demandLabel?: string;
  quantity?: string;
  lineRemark?: string;
  rowExtensions?: Values;
}
export interface AllocationInput extends LotTags {
  lineId: Id;
  lotId: Id;
  quantity: string;
}
export interface Allocation extends LotTags {
  lineId: Id;
  lotId?: Id;
  lotIdLabel?: string;
  allocatedQuantity?: string;
  targetId?: Id;
  targetIdLabel?: string;
  targetKind?: string;
}
interface References {
  sourceType?: Source;
  sourceId?: Id;
  mpsId?: Id;
  warehouseId?: Id;
}
export interface Notice extends References {
  applicationId?: Id;
  applicationIdLabel?: string;
  countId?: Id;
  countIdLabel?: string;
  issueImages?: string;
  issueFiles?: import('/@/components/support/file-upload/file-preview').UploadPreviewFile[];
  forceReason?: string;
  id: Id;
  version: number;
  number?: string;
  /** 仅详情返回授权可见的有效调拨单号。 */
  allotNumbers?: string[];
  status?: string;
  date?: string | null;
  dueDate?: string | null;
  sourceIdLabel?: string;
  mpsIdLabel?: string;
  warehouseIdLabel?: string;
  totalQuantity?: string;
  remark?: string;
  createByName?: string;
  createTime?: string;
  updateByName?: string;
  updateTime?: string;
  extensions?: Values;
  lines?: Line[];
  allocations?: Allocation[];
}
export interface OptionQuery extends References {
  id?: Id;
  field: Reference;
  demand?: string;
  keyword?: string;
}
export interface Query extends HeaderQuery, References {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  extensionFilter?: string;
}
