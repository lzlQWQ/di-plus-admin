/*
 * 部位档案管理端接口契约模型（Long -> Id，受控字段均可选）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { ProcessOrderDirection } from '../group/group-model';

/** 部位档案乐观锁目标定位参数 */
export interface ProcessPartTargetDTO {
  id: Id;
  version: number;
}

/** 部位档案树查询与导出参数 */
export interface ProcessPartQueryDTO {
  partType: number;
  code?: string;
  name?: string;
  status?: number;
  remark?: string;
}

/** 部位档案下拉选项查询参数（GET /admin/process/part/options） */
export interface ProcessPartOptionQueryDTO {
  partType?: number;
  onlyEnabled?: boolean;
}

/** 部位档案受控视图模型（支持递归 children 树形展示） */
export interface ProcessPartVO {
  id: Id;
  version: number;
  partType?: number | null;
  parentId?: Id | null;
  code?: string | null;
  autoCode?: number | null;
  shortCode?: string | null;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  defaultOperationId?: Id | null;
  defaultOperationCode?: string | null;
  defaultOperationName?: string | null;
  defaultOperationStatus?: number | null;
  isAccessoryBomPart?: number | null;
  partIdentification?: number | null;
  sortOrder?: number | null;
  status?: number | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
  children?: ProcessPartVO[];
}

/** 部位档案新建请求体 */
export interface ProcessPartAddDTO {
  partType?: number | null;
  parentId?: Id | null;
  code?: string | null;
  shortCode?: string | null;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  defaultOperationId?: Id | null;
  isAccessoryBomPart?: number | null;
  partIdentification?: number | null;
  sortOrder?: number | null;
  remark?: string | null;
}

/** 部位档案编辑请求体（不含 partType，编辑禁改部位类型） */
export interface ProcessPartUpdateDTO extends Omit<ProcessPartAddDTO, 'partType'> {
  id: Id;
  version: number;
}

/** 部位档案同级上下移请求体 */
export interface ProcessPartOrderMoveDTO {
  id: Id;
  version: number;
  direction: ProcessOrderDirection;
}

/** 部位档案同类型跨级移动请求体（顶级传 '0'） */
export interface ProcessPartMoveDTO {
  id: Id;
  version: number;
  targetParentId: Id;
}

/** 部位档案批量启停与删除请求体 */
export interface ProcessPartBatchDTO {
  items: ProcessPartTargetDTO[];
}

/** 部位档案 11 列仅新增同步导入行模型（全字符串原文） */
export interface ProcessPartImportDTO extends Record<string, string> {
  partType: string;
  parentCode: string;
  code: string;
  shortCode: string;
  name: string;
  nameEn: string;
  nameTw: string;
  nameVi: string;
  nameJa: string;
  isAccessoryBomPart: string;
  remark: string;
}

/** 部位档案变更记录分页查询参数 */
export interface ProcessPartLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 部位档案受控变更摘要日志视图 */
export interface ProcessPartLogVO {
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
