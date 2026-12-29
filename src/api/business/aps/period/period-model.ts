/*
 * 排产档案-生产周期前端接口模型定义（严格遵守 Long/BigDecimal 字符串跨端序列化契约，不含提前期字段）
 *
 * @author lzl
 * @since 2026-12-28
 */
import type { Id } from '/@/types/id';

/** 周期子节点参数视图模型（对应 aps_period_child，受控字段按权限可省略） */
export interface ApsPeriodChildVO {
  id?: Id;
  periodRowId?: Id | null;
  workflowRowId?: Id;
  workflowChildId: Id;
  pendingFlag?: boolean;
  nodeId?: Id;
  nodeName?: string | null;
  nodeType?: number | null;
  scheduleType?: number;
  sortOrder?: number;
  selectedFlag?: number;
  readyDays?: number | null;
  productionDays?: number | null;
  warningDays?: number | null;
  rowExtensions?: Record<string, string[]>;
}

/** 周期节点参数视图模型（对应 aps_period_row 及来源流程回显与只读计算列） */
export interface ApsPeriodRowVO {
  id?: Id;
  periodId?: Id;
  workflowRowId: Id;
  pendingFlag?: boolean;
  nodeVersion?: number | null;
  nodeId?: Id;
  nodeName?: string | null;
  nodeType?: number | null;
  scheduleType?: number;
  sortOrder?: number;
  previousRowId?: Id | null;
  previousNodeName?: string | null;
  nextRowId?: Id | null;
  nextNodeName?: string | null;
  controlRowId?: Id | null;
  controlNodeName?: string | null;
  endFlag?: number;
  readyDays?: number | null;
  productionDays?: number | null;
  warningDays?: number | null;
  /** 目标产能（后端 BigDecimal 全局序列化为十进制字符串） */
  targetCapacity?: string | null;
  parallelFlag?: number | null;
  /** 类型 7 子流程汇总周期（系统只读计算结果） */
  summaryDays?: number | null;
  /** 与主节点相差天数（系统只读计算结果） */
  diffDays?: number | null;
  children?: ApsPeriodChildVO[];
  rowExtensions?: Record<string, string[]>;
}

/** 生产周期主档列表、详情、行结构与订单候选共用视图模型 */
export interface ApsPeriodVO {
  id: Id;
  version: number;
  workflowVersion?: number | null;
  extensions?: Record<string, string[]>;
  name?: string;
  workflowId?: Id;
  workflowName?: string | null;
  orderType?: number | null;
  flexibleDays?: number | null;
  fabricWarningDays?: number | null;
  accessoryWarningDays?: number | null;
  categoryIds?: Id[];
  categoryNames?: string[];
  expiryLeadDays?: number | null;
  disabledFlag?: number;
  rows?: ApsPeriodRowVO[];
  children?: ApsPeriodChildVO[];
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 生产周期分页、明细、订单选方案及导出查询参数 */
export interface ApsPeriodQueryDTO {
  pageNum?: number;
  pageSize?: number;
  name?: string;
  orderType?: number;
  disabledFlag?: number;
  onlyEnabled?: boolean;
  periodId?: Id;
  nodeId?: Id;
  nodeName?: string;
  forOrder?: boolean;
  extensionFilter?: string;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 生产周期下拉候选查询参数 */
export interface ApsPeriodOptionQueryDTO {
  name?: string;
  orderType?: number;
  onlyEnabled?: boolean;
  disabledFlag?: number;
}

/** 周期子节点参数写入项 */
export interface ApsPeriodChildSaveDTO {
  id?: Id;
  workflowChildId: Id;
  selectedFlag?: number;
  readyDays?: number;
  productionDays?: number;
  warningDays?: number;
  rowExtensions?: Record<string, string[]>;
}

/** 周期节点参数写入项（不包含只读计算列 summaryDays/diffDays，不含提前期） */
export interface ApsPeriodRowSaveDTO {
  id?: Id;
  workflowRowId: Id;
  readyDays?: number;
  productionDays?: number;
  warningDays?: number;
  clearWarningDays?: boolean;
  /** 目标产能高精度十进制字符串（如 '0.0000'、'123.4500'） */
  targetCapacity?: string | null;
  clearTargetCapacity?: boolean;
  parallelFlag?: number;
  rowExtensions?: Record<string, string[]>;
  children?: ApsPeriodChildSaveDTO[];
}

/** 生产周期主档新增参数 */
export interface ApsPeriodAddDTO {
  name?: string;
  workflowId?: Id;
  workflowVersion?: number;
  flexibleDays?: number | null;
  fabricWarningDays?: number | null;
  accessoryWarningDays?: number | null;
  expiryLeadDays?: number | null;
  categoryIds?: Id[];
  rows?: ApsPeriodRowSaveDTO[];
  extensions?: Record<string, string[]>;
  designRevision?: number;
}

/** 生产周期主档编辑参数（仅提交有权差异，款号分类以增删差异提交） */
export interface ApsPeriodUpdateDTO {
  id: Id;
  version: number;
  workflowVersion?: number;
  name?: string;
  workflowId?: Id;
  flexibleDays?: number | null;
  fabricWarningDays?: number | null;
  accessoryWarningDays?: number | null;
  expiryLeadDays?: number | null;
  addedCategoryIds?: Id[];
  removedCategoryIds?: Id[];
  extensions?: Record<string, string[]>;
  designRevision?: number;
}

/** 批量删除生产周期定位配对项 */
export interface ApsPeriodTargetDTO {
  id: Id;
  version: number;
}

/** 批量删除生产周期主档请求参数 */
export interface ApsPeriodDeleteDTO {
  items: ApsPeriodTargetDTO[];
}

/** 保存周期节点参数与子流程子节点参数请求参数 */
export interface ApsPeriodSaveRowsDTO {
  id: Id;
  version: number;
  workflowVersion: number;
  designRevision?: number;
  rows: ApsPeriodRowSaveDTO[];
}

/** 启用/禁用生产周期状态流转请求参数 */
export interface ApsPeriodStatusDTO {
  id: Id;
  version: number;
  currentDisabledFlag: number;
  targetDisabledFlag: number;
}
