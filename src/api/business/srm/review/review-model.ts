import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Id } from '/@/types/id';

export type ReviewCenter = 'DEV' | 'SUPPLY';
export type ReviewKind = 'FIRST' | 'PERIOD';
export type ReviewStatus = 'PENDING' | 'APPROVED' | 'KEPT' | 'FROZEN' | 'CANCELLED';

export interface ReviewQuery extends PageParamModel {
  relationId?: Id;
  archiveId?: Id;
  center?: ReviewCenter;
  kind?: ReviewKind;
  status?: ReviewStatus;
  overdue?: boolean;
  unclaimed?: boolean;
  noticeFailed?: boolean;
  extensionFilter?: string;
}

export interface ReviewTask {
  id: Id;
  version: number;
  relationId?: Id;
  archiveId?: Id;
  archiveName?: string;
  categoryPath?: string;
  ownerName?: string;
  receiverName?: string;
  formalRound?: number;
  kind?: ReviewKind;
  center?: ReviewCenter;
  status?: ReviewStatus;
  periodStart?: string;
  dueDate?: string;
  createTime?: string;
  completedTime?: string;
  reason?: string;
  scoreVersion?: number;
  applicationId?: Id;
  overdue?: boolean;
  unclaimed?: boolean;
  noticeFailed?: boolean;
  inApproval?: boolean;
  canKeep?: boolean;
  canScore?: boolean;
  finished?: boolean;
  peerPending?: boolean;
  extensions?: Record<string, string[]>;
}

export interface ReviewKeep {
  id: Id;
  version: number;
  reason: string;
  extensions?: Record<string, string[]>;
}

export interface ReviewResult {
  id: Id;
  success: boolean;
  message: string;
}

export interface ReviewScan {
  processed: number;
  failed: number;
  sent: number;
}
