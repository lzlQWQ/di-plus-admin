import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { SRM_RELATION_ACTION_ENUM, SRM_RELATION_STATE_ENUM, SRM_RELATION_STATUS_ENUM } from '/@/constants/business/srm/relation/relation-const';

export type RelationAction = keyof typeof SRM_RELATION_ACTION_ENUM;
export type RelationState = keyof typeof SRM_RELATION_STATE_ENUM;
export type ChangeStatus = keyof typeof SRM_RELATION_STATUS_ENUM;
export type Decision = Exclude<ChangeStatus, 'PENDING' | 'WITHDRAWN'>;
export type RelationMode = RelationAction | 'DETAIL' | 'CHANGE';

interface BaseQuery extends PageParamModel {
  archiveId?: Id;
  extensionFilter?: string;
}
export interface RelationQuery extends BaseQuery {
  categoryId?: Id;
  ownerId?: Id;
  primaryFlag?: boolean;
  cooperationState?: RelationState;
  enabled?: boolean;
  keyword?: string;
  effectiveGrade?: string;
  center?: 'DEV' | 'SUPPLY';
}
export interface ChangeQuery extends BaseQuery {
  relationId?: Id;
  action?: RelationAction;
  status?: ChangeStatus;
  mine?: boolean;
}
export interface Versioned {
  id: Id;
  version: number;
  extensions?: Record<string, string[]>;
}
interface ArchiveRow extends Versioned {
  adminTrial?: boolean;
  archiveId?: Id;
  archiveName?: string;
  categoryId?: Id;
  categoryPath?: string;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
}
export interface RelationVO extends ArchiveRow {
  archiveCode?: string;
  primaryFlag?: boolean;
  cooperationState?: RelationState;
  ownerId?: Id;
  ownerName?: string;
  enabled?: boolean;
  formalRound?: number;
  formalTime?: string;
  stateTime?: string;
  removedTime?: string;
  effectiveGrade?: string;
}
export interface RelationChangeVO extends ArchiveRow {
  categoryIds?: Id[];
  relationId?: Id;
  action?: RelationAction;
  status?: ChangeStatus;
  previousState?: RelationState;
  targetState?: RelationState;
  previousOwnerName?: string;
  targetOwnerName?: string;
  replacementId?: Id;
  replacementPath?: string;
  reason?: string;
  attachmentId?: Id;
  attachment?: UploadPreviewFile;
  opinion?: string;
  number?: string;
  approverName?: string;
  canDecide?: boolean;
  canWithdraw?: boolean;
  impact?: string;
}
export interface ChangeInput {
  archiveId: Id;
  action: RelationAction;
  reason: string;
  attachmentId?: Id;
  extensions?: Record<string, string[]>;
  relationId?: Id;
  version?: number;
  categoryIds?: Id[];
  targetState?: RelationState;
  targetOwnerId?: Id;
  replacementId?: Id;
}
