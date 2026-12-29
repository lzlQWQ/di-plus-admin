import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Id } from '/@/types/id';

export interface ExternalModule {
  kind: string;
  title: string;
}

export interface ExternalRecordQuery extends PageParamModel {
  keyword?: string;
  appId?: string;
  externalId?: string;
  referenceNo?: string;
  withdrawn?: boolean;
}

export interface ExternalRecord {
  id: Id;
  kind: string;
  appId?: string;
  externalId?: string;
  sourceVersion?: string;
  docNo?: string;
  title?: string;
  completedAt?: string;
  referenceNo?: string;
  withdrawn: boolean;
  reason?: string;
  createTime: string;
  updateTime: string;
  lines?: ExternalRecordLine[];
}

export interface ExternalRecordLine {
  lineNo?: string;
  itemCode?: string;
  quantity?: string;
  unit?: string;
  referenceLineNo?: string;
}
