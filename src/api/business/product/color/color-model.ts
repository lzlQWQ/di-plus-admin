import type { Id } from '/@/types/id';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

/** 颜色分类。受控字段未获查看权时服务端省略该属性。 */
export interface ProductColorCategoryVO {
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
  categoryType?: number | null;
  threadFlag?: boolean | null;
  sortOrder?: number | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type ProductColorCategoryInput = Pick<
  ProductColorCategoryVO,
  'code' | 'name' | 'nameEn' | 'nameTw' | 'nameVi' | 'nameJa' | 'parentId' | 'categoryType' | 'threadFlag' | 'sortOrder'
>;

export interface ProductColorCategoryQueryDTO {
  keyword?: string;
  parentId?: Id;
}

/** 颜色档案。受控字段未获查看权时服务端省略该属性。 */
export interface ProductColorVO {
  id: Id;
  version: number;
  code?: string | null;
  readonly autoCode?: boolean;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  categoryId?: Id | null;
  customerColorCode?: string | null;
  customerColorName?: string | null;
  imageFileId?: Id | null;
  imageFile?: UploadPreviewFile | null;
  commonFlag?: boolean | null;
  sortOrder?: number | null;
  approvedFlag?: boolean | null;
  approvedBy?: Id | null;
  approvedByName?: string | null;
  approvedTime?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type ProductColorInput = Pick<
  ProductColorVO,
  | 'code'
  | 'name'
  | 'nameEn'
  | 'nameTw'
  | 'nameVi'
  | 'nameJa'
  | 'categoryId'
  | 'customerColorCode'
  | 'customerColorName'
  | 'imageFileId'
  | 'commonFlag'
  | 'sortOrder'
>;

export interface ProductColorQueryDTO {
  garmentOnly?: boolean;
  keyword?: string;
  categoryId?: Id;
  commonFlag?: boolean;
  disabledFlag?: boolean;
  approvedFlag?: boolean;
}
