import type { Id } from '/@/types/id';

/** 物料分类按照字段查看权限返回。 */
export interface MaterialCategoryVO {
  id: Id;
  version: number;
  code?: string | null;
  readonly autoCode?: boolean;
  name?: string | null;
  parentId?: Id | null;
  kindId?: Id | null;
  sortOrder?: number | null;
  inspectionFree?: boolean | null;
  shelfLife?: number | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateTime?: string | null;
}

export type MaterialCategoryInput = Pick<
  MaterialCategoryVO,
  'code' | 'name' | 'parentId' | 'kindId' | 'sortOrder' | 'inspectionFree' | 'shelfLife' | 'remark'
>;

export interface MaterialCategoryQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
}
