/*
 * 工艺说明分类与工艺说明管理端接口契约模型（Long -> Id，受控属性可选）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

/** 同级调序方向 */
export type ProductArchiveOrderDirection = 'UP' | 'DOWN';

/** 乐观锁目标定位参数 */
export interface ProductCraftTargetDTO {
  id: Id;
  version: number;
}

/** 受保护产品技术文件元信息（不含直读 URL，统一经受控流式接口读取） */
export interface ProductTechFileMetaVO {
  id: Id;
  fileName?: string | null;
  fileType?: string | null;
  fileSize?: number | null;
}

/** 工艺说明分类树节点视图模型（无虚拟根，受字段权限裁剪） */
export interface ProductCraftCategoryVO {
  id: Id;
  version: number;
  parentId?: Id | null;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  sortOrder?: number | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
  children?: ProductCraftCategoryVO[];
}

/** 工艺说明分类新建请求体 */
export interface ProductCraftCategoryAddDTO {
  parentId?: Id | null;
  code?: string | null;
  name?: string | null;
  sortOrder?: number | null;
  remark?: string | null;
}

/** 工艺说明分类编辑请求体 */
export interface ProductCraftCategoryUpdateDTO extends ProductCraftCategoryAddDTO {
  id: Id;
  version: number;
}

/** 工艺说明分类同级调序请求体 */
export interface ProductCraftCategorySortDTO {
  id: Id;
  version: number;
  direction: ProductArchiveOrderDirection;
}

/** 工艺说明分类跨级移动请求体（顶级传 '0'） */
export interface ProductCraftCategoryMoveDTO {
  id: Id;
  version: number;
  targetParentId: Id;
}

/** 工艺说明分类单条删除定位请求体 */
export interface ProductCraftCategoryDeleteDTO {
  id: Id;
  version: number;
}

/** 工艺说明分页与导出查询参数 */
export interface ProductCraftQueryDTO extends PageParamModel {
  categoryId?: Id;
  code?: string;
  name?: string;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 工艺说明视图模型（受字段权限裁剪） */
export interface ProductCraftVO {
  id: Id;
  version: number;
  categoryId?: Id | null;
  categoryName?: string | null;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  description?: string | null;
  imageFileIds?: Id[] | null;
  imageFiles?: ProductTechFileMetaVO[] | null;
  attachmentFileIds?: Id[] | null;
  attachmentFiles?: ProductTechFileMetaVO[] | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 工艺说明新建请求体 */
export interface ProductCraftAddDTO {
  categoryId?: Id | null;
  code?: string | null;
  name?: string | null;
  description?: string | null;
  imageFileIds?: Id[] | null;
  attachmentFileIds?: Id[] | null;
  remark?: string | null;
}

/** 工艺说明编辑请求体 */
export interface ProductCraftUpdateDTO extends ProductCraftAddDTO {
  id: Id;
  version: number;
}

/** 工艺说明批量逻辑删除请求体 */
export interface ProductCraftBatchDeleteDTO {
  items: ProductCraftTargetDTO[];
}

/** 工艺说明变更记录分页查询参数 */
export interface ProductCraftLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 工艺说明受控变更摘要日志视图 */
export interface ProductCraftLogVO {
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
