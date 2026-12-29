import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Values } from '/@/components/business/design/page-design';

export interface DirectoryInput {
  code?: string;
  mainName?: string;
  firstName?: string;
  name?: string;
  importance?: number;
  remark?: string;
  materialCategoryIds?: Id[];
  craftIds?: Id[];
  aliases?: string[];
  extensions?: Values;
}

export interface DirectoryVO extends DirectoryInput {
  id: Id;
  version: number;
  autoCode?: boolean;
  codeLocked?: boolean;
  materialCategoryNames?: string[];
  craftNames?: string[];
  enabled?: boolean;
  partnerCount?: number;
  pausedCount?: number;
  eliminatedCount?: number;
  selectableCount?: number;
  createTime?: string;
  updateTime?: string;
}

export interface DirectoryQuery {
  id?: Id;
  mainName?: string;
  firstName?: string;
  keyword?: string;
  importance?: number;
  enabled?: boolean;
  extensionFilter?: string;
}
export type DirectoryPage = DirectoryQuery & PageParamModel;
export type DirectoryTarget = Pick<DirectoryVO, 'id' | 'version'>;
export interface DirectoryPartner {
  archiveId: Id;
  code?: string;
  name?: string;
  cooperationState?: string;
  selectable?: boolean;
}
export interface DirectoryCheck {
  rowNumber: number;
  message?: string;
}
