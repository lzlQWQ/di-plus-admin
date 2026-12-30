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
  /** 详情返回的本地版本，与来源系统版本无关。 */
  version?: number;
  localEdited?: boolean;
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

/** 只更正本地记录内容，来源身份及状态不参与提交。 */
export interface ExternalRecordUpdate {
  id: Id;
  version: number;
  docNo?: string;
  title?: string;
  completedAt?: string;
  referenceNo?: string;
  lines?: ExternalRecordLine[];
  /** 部分列可修改时按本地版本内的原始零基序号提交，与整组 lines 互斥。 */
  linePatches?: Array<{ index: number } & Partial<ExternalRecordLine>>;
}
