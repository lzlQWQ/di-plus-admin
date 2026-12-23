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
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  qualifiedLine?: number | null;
  weaveType?: number | null;
  inspectionMinutes?: number | null;
  readyMaterials?: boolean | null;
  seasonal?: boolean | null;
  fancyShape?: boolean | null;
  sizeRuleType?: number | null;
  shelfLife?: number | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type MaterialCategoryInput = Pick<
  MaterialCategoryVO,
  'code' | 'name' | 'parentId' | 'kindId' | 'sortOrder' | 'inspectionFree' | 'nameEn' | 'nameTw' | 'nameVi' | 'nameJa' | 'qualifiedLine' | 'weaveType' | 'inspectionMinutes' | 'readyMaterials' | 'seasonal' | 'fancyShape' | 'sizeRuleType' | 'shelfLife' | 'remark'
>;

export interface MaterialCategoryQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
}
