/*
 * 套装部位档案管理端接口契约模型（Long -> Id，受控属性可选）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

/** 套装部位档案乐观锁目标定位参数 */
export interface ProductSuitPartTargetDTO {
  id: Id;
  version: number;
}

/** 套装部位档案分页与导出查询参数 */
export interface ProductSuitPartQueryDTO extends PageParamModel {
  code?: string;
  name?: string;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 套装部位档案视图模型（受字段权限裁剪） */
export interface ProductSuitPartVO {
  id: Id;
  version: number;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 套装部位档案新建请求体 */
export interface ProductSuitPartAddDTO {
  code?: string | null;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  remark?: string | null;
}

/** 套装部位档案编辑请求体（仅提交定位与差异可改字段） */
export interface ProductSuitPartUpdateDTO extends ProductSuitPartAddDTO {
  id: Id;
  version: number;
}

/** 套装部位档案带版本批量删除请求体 */
export interface ProductSuitPartBatchDeleteDTO {
  items: ProductSuitPartTargetDTO[];
}

/** 套装部位档案变更记录分页查询参数 */
export interface ProductSuitPartLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 套装部位档案受控变更摘要日志视图 */
export interface ProductSuitPartLogVO {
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
