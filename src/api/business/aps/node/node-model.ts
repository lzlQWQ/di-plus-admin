/*
 * 排产档案-生产节点管理端接口契约模型（Long -> Id，BigDecimal -> string | null）
 *
 * @author lzl
 * @since 2026-12-28
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

/** 生产节点上下移方向 */
export type ApsNodeOrderDirection = 'UP' | 'DOWN';

/** 生产节点批量删除定位与版本号配对项 */
export interface ApsNodeTargetDTO {
  id: Id;
  version: number;
}

/** 生产节点分页、导出与下拉候选共用查询参数 */
export interface ApsNodeQueryDTO extends PageParamModel {
  /** 节点名称模糊筛选 */
  name?: string;
  /** 列表适用订单类型精确筛选：0订单、1板单 */
  orderType?: number;
  /** 候选适用订单类型：0大货、1样板、2面料生产订单 */
  applicableOrderType?: number;
  /** 是否排除子流程节点（类型 7） */
  excludeSubProcess?: boolean;
  /** 动态字段快捷筛选序列化条件 */
  extensionFilter?: string;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 生产节点下拉候选查询参数（GET /admin/aps/node/options） */
export interface ApsNodeOptionQueryDTO {
  name?: string;
  orderType?: number;
  applicableOrderType?: number;
  excludeSubProcess?: boolean;
}

/** 生产节点受控视图模型（全部受控字段可选，BigDecimal 均按 string | null 收发） */
export interface ApsNodeVO {
  id: Id;
  version: number;
  extensions?: Record<string, string[]>;

  /** 基础信息 */
  name?: string | null;
  shortName?: string | null;
  externalId?: number | null;
  nodeType?: number | null;
  orderType?: number | null;
  sortOrder?: number | null;
  remark?: string | null;

  /** 取数条件 */
  sourceType?: number | null;
  dateType?: number | null;
  dateSource?: number | null;
  termType?: number | null;
  materialSource?: number | null;
  mainMaterialFlag?: number | null;
  closeNeedQtyFlag?: number | null;
  processGroupType?: number | null;
  processGroupId?: Id | null;
  processGroupName?: string | null;
  sendType?: number | null;
  externalProcessId?: Id | null;
  externalProcessName?: string | null;
  externalProcessIds?: Id[] | null;
  externalProcessNames?: string[] | null;
  processId?: Id | null;
  processCode?: string | null;
  processName?: string | null;
  processMatchType?: number | null;
  onlineFlag?: number | null;
  sendFactoryIds?: Id[] | null;
  sendFactoryNames?: string[] | null;
  receiveFactoryIds?: Id[] | null;
  receiveFactoryNames?: string[] | null;
  belongFactoryIds?: Id[] | null;
  belongFactoryNames?: string[] | null;
  materialCategoryIds?: Id[] | null;
  materialCategoryNames?: string[] | null;
  reportNodeCode?: string | null;
  reportNodeName?: string | null;

  /** 计算与完成规则 */
  reachRate?: string | null;
  fullCapacityRate?: string | null;
  previousDayRate?: string | null;
  finishPercentType?: number | null;
  qtySource?: number | null;
  actualRateType?: number | null;
  handoverQtyType?: number | null;
  manualFinishFlag?: number | null;
  orderClosedFlag?: number | null;
  mergeFlag?: number | null;
  byFinishQtyFlag?: number | null;
  preciseTimeFlag?: number | null;
  releaseStockType?: number | null;

  /** 只读审计字段 */
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 生产节点新建请求体 */
export interface ApsNodeAddDTO {
  name?: string | null;
  shortName?: string | null;
  externalId?: number | null;
  nodeType?: number | null;
  orderType?: number | null;
  sortOrder?: number | null;
  remark?: string | null;

  sourceType?: number | null;
  dateType?: number | null;
  dateSource?: number | null;
  termType?: number | null;
  materialSource?: number | null;
  mainMaterialFlag?: number | null;
  closeNeedQtyFlag?: number | null;
  processGroupType?: number | null;
  processGroupId?: Id | null;
  sendType?: number | null;
  externalProcessId?: Id | null;
  externalProcessIds?: Id[] | null;
  processId?: Id | null;
  processMatchType?: number | null;
  onlineFlag?: number | null;
  sendFactoryIds?: Id[] | null;
  receiveFactoryIds?: Id[] | null;
  belongFactoryIds?: Id[] | null;
  materialCategoryIds?: Id[] | null;
  reportNodeCode?: string | null;

  reachRate?: string | null;
  fullCapacityRate?: string | null;
  previousDayRate?: string | null;
  finishPercentType?: number | null;
  qtySource?: number | null;
  actualRateType?: number | null;
  handoverQtyType?: number | null;
  manualFinishFlag?: number | null;
  orderClosedFlag?: number | null;
  mergeFlag?: number | null;
  byFinishQtyFlag?: number | null;
  preciseTimeFlag?: number | null;
  releaseStockType?: number | null;

  designRevision?: number | null;
  extensions?: Record<string, string[]> | null;
}

/** 生产节点编辑请求体（仅提交有权差异与乐观锁版本） */
export interface ApsNodeUpdateDTO extends ApsNodeAddDTO {
  id: Id;
  version: number;
}

/** 生产节点批量删除请求体 */
export interface ApsNodeDeleteDTO {
  items: ApsNodeTargetDTO[];
}

/** 生产节点相邻上下移调序请求体 */
export interface ApsNodeSequenceDTO {
  id: Id;
  version: number;
  direction: ApsNodeOrderDirection;
  adjacentId: Id;
  adjacentVersion: number;
  query?: ApsNodeQueryDTO;
}
