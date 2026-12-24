/*
 * 工序组档案管理端接口契约模型（Long -> Id，受控字段均可选）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

/** 工序领域乐观锁目标定位参数 */
export interface ProcessGroupTargetDTO {
  id: Id;
  version: number;
}

/** 工序领域同级调序方向（跨端统一大写 UP / DOWN） */
export type ProcessOrderDirection = 'UP' | 'DOWN';

/** 工序组档案分页、导出与默认序上移/下移查询参数 */
export interface ProcessGroupQueryDTO extends PageParamModel {
  code?: string;
  name?: string;
  type?: number;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 工序组档案受控视图模型（全部受控业务与审计属性均可选） */
export interface ProcessGroupVO {
  id: Id;
  version: number;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  type?: number | null;
  sortOrder?: number | null;
  isHanging?: number | null;
  isDefaultGroupDefaultOp?: number | null;
  logisticsPoint?: number | null;
  isSewingPrice?: number | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 工序组档案新建请求体 */
export interface ProcessGroupAddDTO {
  code?: string | null;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  type?: number | null;
  sortOrder?: number | null;
  isHanging?: number | null;
  isDefaultGroupDefaultOp?: number | null;
  logisticsPoint?: number | null;
  isSewingPrice?: number | null;
  remark?: string | null;
}

/** 工序组档案编辑请求体（仅传主键、版本及实际变化的授权可改字段） */
export interface ProcessGroupUpdateDTO extends ProcessGroupAddDTO {
  id: Id;
  version: number;
}

/** 工序组档案默认排序上下移请求体 */
export interface ProcessGroupOrderMoveDTO {
  id: Id;
  version: number;
  direction: ProcessOrderDirection;
  code?: string;
  name?: string;
  type?: number;
  headerFilters?: Array<{ field: string; value: string }>;
}

/** 工序组档案批量删除请求体 */
export interface ProcessGroupActionDTO {
  items: ProcessGroupTargetDTO[];
}

/** 工序组变更记录分页查询参数 */
export interface ProcessGroupLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 工序组受控变更摘要日志视图 */
export interface ProcessGroupLogVO {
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
