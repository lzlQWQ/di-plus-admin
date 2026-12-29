import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type MigrationObject =
  | 'CATEGORY'
  | 'PERSON'
  | 'SUPPLIER'
  | 'FACTORY'
  | 'ACCOUNT'
  | 'RELATION'
  | 'MATERIAL'
  | 'SCORE'
  | 'HISTORY'
  | 'RECONCILE';
export type ScoreKey = 'ypjq' | 'sjjg' | 'pz' | 'kfnl' | 'zl' | 'jq' | 'scjg' | 'cnbz' | 'xyph' | 'sclhx';

export interface SourceLine {
  sourceId?: string;
  sourceTime?: string;
  targetId?: Id;
  archiveId?: Id;
  categoryId?: Id;
  ownerId?: Id;
  code?: string;
  name?: string;
  mainName?: string;
  firstName?: string;
  erpId?: string;
  creditCode?: string;
  primaryFlag?: boolean;
  cooperationState?: string;
  grade?: string;
  invoice?: string;
  evidence?: string;
  scores?: Partial<Record<ScoreKey, string>>;
  unreadable?: boolean;
  wholeOnly?: boolean;
  purchaseUnitText?: string;
  categoryAlias?: string;
}
export interface MigrationLine {
  id: Id;
  lineNo?: number;
  result?: 'READY' | 'SUCCESS' | 'FAILED' | 'SKIPPED';
  difference?: string;
  reason?: string;
  pendingSync?: boolean;
  invoiceAbility?: 'YES' | 'NO' | 'UNKNOWN';
  source?: SourceLine;
}
export interface Precheck {
  batchNo: string;
  sourceSystem: 'WEAVER' | 'YIZHI';
  objectType: MigrationObject;
  templateVersion: 'SRM-1';
  cutoffTime: string;
  lines: SourceLine[];
  extensions?: Values;
}
export type BatchFields = Partial<Omit<Precheck, 'lines'>>;
export interface Batch extends BatchFields {
  id: Id;
  version: number;
  state?: 'CHECKED' | 'IMPORTED';
  totalCount?: number;
  successCount?: number;
  skipCount?: number;
  failCount?: number;
  createTime?: string;
  lines?: MigrationLine[];
}
export type MigrationQuery = HeaderQuery &
  Pick<Batch, 'batchNo' | 'sourceSystem' | 'objectType' | 'state'> & {
    pageNum: number;
    pageSize: number;
    extensionFilter?: string;
    failedOnly?: boolean;
  };
