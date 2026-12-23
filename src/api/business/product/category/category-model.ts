import type { Id } from '/@/types/id';

/** 款号分类。受控字段未获查看权时服务端省略该属性。 */
export interface ProductCategoryVO {
  id: Id;
  version: number;
  code?: string | null;
  readonly autoCode?: boolean;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  parentId?: Id | null;
  nameEnAbbr?: string | null;
  industryCode?: string | null;
  standard?: string | null;
  customized?: boolean | null;
  sortOrder?: number | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type ProductCategoryInput = Pick<
  ProductCategoryVO,
  'code' | 'name' | 'nameEn' | 'nameTw' | 'nameVi' | 'nameJa' | 'parentId' | 'nameEnAbbr' | 'industryCode' | 'standard' | 'customized' | 'sortOrder' | 'remark'
>;

export interface ProductCategoryQueryDTO {
  keyword?: string;
  parentId?: Id;
}
