/*
 * 尺寸部位分类与尺寸部位档案管理端接口契约模型（Long -> Id，BigDecimal -> string | null，受控属性可选）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { ProductArchiveOrderDirection, ProductTechFileMetaVO } from '../craft/craft-model';

/** 尺寸部位乐观锁目标定位参数 */
export interface ProductSizePartTargetDTO {
  id: Id;
  version: number;
}

/** 尺寸部位分类树节点视图模型（无虚拟根，受字段权限裁剪） */
export interface ProductSizePartCategoryVO {
  id: Id;
  version: number;
  parentId?: Id | null;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  sizeGroupId?: Id | null;
  sizeGroupName?: string | null;
  baseSizeId?: Id | null;
  baseSizeCode?: string | null;
  baseSizeName?: string | null;
  detailSkipFlag?: number | null;
  frontImageFileId?: Id | null;
  frontImageFile?: ProductTechFileMetaVO | null;
  backImageFileId?: Id | null;
  backImageFile?: ProductTechFileMetaVO | null;
  sortOrder?: number | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
  children?: ProductSizePartCategoryVO[];
}

/** 尺寸部位分类新建请求体 */
export interface ProductSizePartCategoryAddDTO {
  parentId?: Id | null;
  code?: string | null;
  name?: string | null;
  sizeGroupId?: Id | null;
  baseSizeId?: Id | null;
  detailSkipFlag?: number | null;
  frontImageFileId?: Id | null;
  backImageFileId?: Id | null;
  sortOrder?: number | null;
  remark?: string | null;
}

/** 尺寸部位分类编辑请求体 */
export interface ProductSizePartCategoryUpdateDTO extends ProductSizePartCategoryAddDTO {
  id: Id;
  version: number;
}

/** 尺寸部位分类同级调序请求体 */
export interface ProductSizePartCategorySortDTO {
  id: Id;
  version: number;
  direction: ProductArchiveOrderDirection;
}

/** 尺寸部位分类跨级移动请求体（顶级传 '0'） */
export interface ProductSizePartCategoryMoveDTO {
  id: Id;
  version: number;
  targetParentId: Id;
}

/** 尺寸部位分类单条删除定位请求体 */
export interface ProductSizePartCategoryDeleteDTO {
  id: Id;
  version: number;
}

/** 尺寸部位尺码与跳码明细项（BigDecimal 均按 string | null 建模） */
export interface ProductSizePartValueItemVO {
  sizeId: Id;
  sizeValue?: string | null;
  skipValue?: string | null;
}

/** 矩阵动态尺码列定义（按尺码排序号升序） */
export interface ProductSizePartMatrixSizeColumnVO {
  sizeId: Id;
  code?: string | null;
  name?: string | null;
  sortOrder?: number | null;
}

/** 尺寸部位档案汇总列表与矩阵行视图模型 */
export interface ProductSizePartVO {
  id: Id;
  version: number;
  categoryId?: Id | null;
  categoryName?: string | null;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  unit?: string | null;
  measureMethod?: string | null;
  positiveError?: string | null;
  negativeError?: string | null;
  errorText?: string | null;
  permissibleTolerance?: string | null;
  preSkipRule?: string | null;
  nextSkipRule?: string | null;
  locationRemark?: string | null;
  measureImageFileId?: Id | null;
  measureImageFile?: ProductTechFileMetaVO | null;
  status?: number | null;
  sortOrder?: number | null;
  sizeValues?: ProductSizePartValueItemVO[] | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 尺寸部位矩阵查询结果视图模型 */
export interface ProductSizePartMatrixVO {
  category: ProductSizePartCategoryVO;
  sizes: ProductSizePartMatrixSizeColumnVO[];
  rows: ProductSizePartVO[];
}

/** 尺寸部位汇总分页与导出查询参数 */
export interface ProductSizePartQueryDTO extends PageParamModel {
  categoryId?: Id;
  code?: string;
  name?: string;
  status?: number;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 尺寸部位矩阵查询参数 */
export interface ProductSizePartMatrixQueryDTO {
  categoryId: Id;
  code?: string;
  name?: string;
  status?: number;
}

/** 尺寸部位下拉选项查询参数 */
export interface ProductSizePartOptionQueryDTO {
  categoryId?: Id;
}

/** 尺寸部位整分类原子保存明细行 DTO（仅提交有写权且发生变化的键） */
export interface ProductSizePartBatchRowDTO {
  extensions?: Record<string, string[]>;
  id?: Id;
  version?: number;
  code?: string | null;
  name?: string | null;
  unit?: string | null;
  measureMethod?: string | null;
  positiveError?: string | null;
  negativeError?: string | null;
  errorText?: string | null;
  permissibleTolerance?: string | null;
  preSkipRule?: string | null;
  nextSkipRule?: string | null;
  locationRemark?: string | null;
  measureImageFileId?: Id | null;
  status?: number | null;
  sortOrder?: number | null;
  sizeValues?: ProductSizePartValueItemVO[] | null;
}

/** 尺寸部位整分类原子保存请求体（PUT /admin/product/size-part/batch） */
export interface ProductSizePartBatchSaveDTO {
  categoryId: Id;
  categoryVersion: number;
  baseSizeId?: Id | null;
  detailSkipFlag?: number | null;
  rows: ProductSizePartBatchRowDTO[];
  deleteItems: ProductSizePartTargetDTO[];
}

/** 尺寸部位同分类内上下移请求体 */
export interface ProductSizePartSortDTO {
  id: Id;
  version: number;
  direction: ProductArchiveOrderDirection;
}

/** 尺寸部位批量启停请求体 */
export interface ProductSizePartStatusDTO {
  items: ProductSizePartTargetDTO[];
  status: number;
}

/** 尺寸部位批量跨分类移动请求体 */
export interface ProductSizePartMoveDTO {
  items: ProductSizePartTargetDTO[];
  targetCategoryId: Id;
}

/** 尺寸部位汇总列表独立删除请求体 */
export interface ProductSizePartDeleteDTO {
  items: ProductSizePartTargetDTO[];
}

/** 尺寸部位 13 列同步导入行模型（全字符串原文） */
export interface ProductSizePartImportDTO extends Record<string, string> {
  categoryCode: string;
  code: string;
  name: string;
  unit: string;
  measureMethod: string;
  positiveError: string;
  negativeError: string;
  errorText: string;
  permissibleTolerance: string;
  preSkipRule: string;
  nextSkipRule: string;
  locationRemark: string;
  status: string;
}

/** 尺寸部位变更记录分页查询参数 */
export interface ProductSizePartLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 尺寸部位受控变更摘要日志视图 */
export interface ProductSizePartLogVO {
  id: Id;
  targetDataId: Id;
  businessType: number;
  changeAction?: number | null;
  sourceType?: number | null;
  occurTime?: string | null;
  createTime?: string | null;
  operation?: string | null;
  changeSummary?: string | null;
  operatorUserId?: Id | null;
  operatorUserName?: string | null;
}
