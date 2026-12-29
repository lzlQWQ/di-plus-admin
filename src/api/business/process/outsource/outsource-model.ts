/*
 * 外发工序管理端接口契约模型（Long -> Id，BigDecimal -> string | null）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

/** 外发工序乐观锁目标定位参数 */
export interface ProcessOutsourceTargetDTO {
  id: Id;
  version: number;
}

/** 外发工序列表行内快捷开关白名单字段 */
export type ProcessOutsourceSwitchField = 'status' | 'isWholeSew' | 'isScanInFilter' | 'isOutsourceCut';

/** 外发工序分页与导出查询参数 */
export interface ProcessOutsourceQueryDTO extends PageParamModel {
  outsourceType: number;
  code?: string;
  name?: string;
  factoryTypeId?: Id;
  status?: number;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 外发工序下拉选项查询参数（GET /admin/process/outsource/options） */
export interface ProcessOutsourceOptionQueryDTO {
  outsourceType?: number;
  onlyEnabled?: boolean;
  /** 车间交接点集合过滤（如 [2, 4] 分别对应裁片加工、外发加工），与加工类型相互独立 */
  handoverPoints?: number[];
}

/** 外发工序关联工序组/工序展示明细项 */
export interface ProcessOutsourceRefItemVO {
  id: Id;
  code?: string | null;
  name?: string | null;
  status?: number | null;
}

/** 外发工序受控视图模型（全部受控字段可选，price 为 string | null） */
export interface ProcessOutsourceVO {
  id: Id;
  version: number;
  outsourceType?: number | null;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  factoryTypeId?: Id | null;
  factoryTypeName?: string | null;
  sendType?: number | null;
  price?: string | null;
  businessType?: number | null;
  specialProcessType?: number | null;
  groupIds?: Id[] | null;
  groupNames?: string[] | null;
  groupItems?: ProcessOutsourceRefItemVO[] | null;
  operationIds?: Id[] | null;
  operationNames?: string[] | null;
  operationItems?: ProcessOutsourceRefItemVO[] | null;
  status?: number | null;
  isOutsourceCut?: number | null;
  isWholeSew?: number | null;
  isWholeOutsource?: number | null;
  backBySecondCard?: number | null;
  isOutsourcingIn?: number | null;
  isScanInFilter?: number | null;
  defaultQuote?: number | null;
  defaultItemQuote?: number | null;
  defaultOrderQuote?: number | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 外发工序新建请求体 */
export interface ProcessOutsourceAddDTO {
  outsourceType?: number | null;
  code?: string | null;
  name?: string | null;
  factoryTypeId?: Id | null;
  sendType?: number | null;
  price?: string | null;
  businessType?: number | null;
  specialProcessType?: number | null;
  groupIds?: Id[] | null;
  operationIds?: Id[] | null;
  status?: number | null;
  isOutsourceCut?: number | null;
  isWholeSew?: number | null;
  isWholeOutsource?: number | null;
  backBySecondCard?: number | null;
  isOutsourcingIn?: number | null;
  isScanInFilter?: number | null;
  defaultQuote?: number | null;
  defaultItemQuote?: number | null;
  defaultOrderQuote?: number | null;
  remark?: string | null;
}

/** 外发工序编辑请求体（不含 outsourceType，编辑禁改加工类型） */
export interface ProcessOutsourceUpdateDTO extends Omit<ProcessOutsourceAddDTO, 'outsourceType'> {
  id: Id;
  version: number;
}

/** 外发工序列表行内快捷开关请求体 */
export interface ProcessOutsourceSwitchDTO {
  id: Id;
  version: number;
  field: ProcessOutsourceSwitchField;
  value: number;
}

/** 外发工序批量删除请求体 */
export interface ProcessOutsourceActionDTO {
  items: ProcessOutsourceTargetDTO[];
}

/** 外发工序变更记录分页查询参数 */
export interface ProcessOutsourceLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 外发工序受控变更摘要日志视图 */
export interface ProcessOutsourceLogVO {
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
