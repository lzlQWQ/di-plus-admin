import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type CriterionKind = 'CATEGORY' | 'ITEM' | 'LEVEL' | 'CRAFT' | 'CONTENT' | 'BAD';
export type PhysicalType = 'FABRIC' | 'ACCESSORY' | 'FINISHED';
export interface CriterionQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  kind?: CriterionKind;
  parentId?: Id;
  disabledFlag?: boolean;
  extensionFilter?: string;
}
export interface CriterionFields {
  name?: string;
  nameEn?: string | null;
  kind?: CriterionKind;
  sortOrder?: number;
  parentId?: Id;
  extraParentIds?: Id[];
  accepted?: boolean;
  physicalType?: PhysicalType;
  physicalMin?: string | null;
  physicalMax?: string | null;
  remark?: string | null;
}
export interface CriterionVersion {
  id: Id;
  version: number;
}
export type CriterionPayload = CriterionFields & { extensions?: Values };
export interface CriterionTreeCopy {
  name: string;
  copyTree: CriterionVersion[];
}
export interface QualityCriterionVO extends CriterionVersion, CriterionPayload {
  parentName?: string;
  extraParentNames?: string[];
  disabledFlag?: boolean;
  createBy?: Id;
  updateBy?: Id;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
}
