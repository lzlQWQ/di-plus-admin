/*
 * 排产档案-生产流程前端接口模型定义
 *
 * @author lzl
 * @since 2026-12-28
 */
import type { Id } from '/@/types/id';

/** 流程行相邻调序方向 */
export type ApsWorkflowOrderDirection = 'UP' | 'DOWN';

/** 流程子节点视图模型（对应 aps_workflow_child，受控字段允许按权限省略） */
export interface ApsWorkflowChildVO {
  id: Id;
  workflowRowId?: Id;
  nodeId?: Id;
  nodeName?: string | null;
  nodeType?: number | null;
  scheduleType?: number;
  sortOrder?: number;
  rowExtensions?: Record<string, string[]>;
}

/** 流程节点行视图模型（对应 aps_workflow_row，受控字段允许按权限省略） */
export interface ApsWorkflowRowVO {
  id: Id;
  workflowId?: Id;
  nodeId?: Id;
  nodeName?: string | null;
  nodeType?: number | null;
  scheduleType?: number;
  previousRowId?: Id | null;
  previousNodeName?: string | null;
  nextRowId?: Id | null;
  nextNodeName?: string | null;
  processGroupIds?: Id[];
  processGroupNames?: string[];
  departmentIds?: Id[];
  departmentNames?: string[];
  sortOrder?: number;
  controlRowId?: Id | null;
  controlNodeName?: string | null;
  endFlag?: number;
  children?: ApsWorkflowChildVO[];
  rowExtensions?: Record<string, string[]>;
}

/** 推算参与周期节点视图模型（对应 aps_workflow_term） */
export interface ApsWorkflowTermVO {
  id: Id;
  calcId?: Id;
  workflowRowId?: Id;
  workflowRowNodeName?: string | null;
  mode?: number;
  rowExtensions?: Record<string, string[]>;
}

/** 推算目标视图模型（对应 aps_workflow_calc） */
export interface ApsWorkflowCalculationVO {
  id: Id;
  workflowId?: Id;
  startType?: number;
  startRowId?: Id | null;
  startNodeName?: string | null;
  targetRowId?: Id;
  targetNodeName?: string | null;
  terms?: ApsWorkflowTermVO[];
  rowExtensions?: Record<string, string[]>;
}

/** 生产流程主档列表、详情与结构共用视图模型 */
export interface ApsWorkflowVO {
  id: Id;
  version: number;
  extensions?: Record<string, string[]>;
  name?: string;
  orderType?: number;
  reverseDateType?: number | null;
  startDateCalc?: number | null;
  orderClass?: string | null;
  orderClassName?: string | null;
  billTag?: number | null;
  reportType?: number | null;
  forwardDateType?: number | null;
  delayDayType?: number | null;
  rows?: ApsWorkflowRowVO[];
  calculations?: ApsWorkflowCalculationVO[];
  terms?: ApsWorkflowTermVO[];
  children?: ApsWorkflowChildVO[];
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 生产流程分页、明细行、推算及导出查询参数 */
export interface ApsWorkflowQueryDTO {
  pageNum?: number;
  pageSize?: number;
  name?: string;
  orderType?: number;
  requireMainRow?: boolean;
  workflowId?: Id;
  nodeId?: Id;
  nodeName?: string;
  startType?: number;
  startRowId?: Id;
  extensionFilter?: string;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 生产流程下拉选项查询参数 */
export interface ApsWorkflowOptionQueryDTO {
  name?: string;
  orderType?: number;
  requireMainRow?: boolean;
}

/** 生产流程主档新增参数 */
export interface ApsWorkflowAddDTO {
  name?: string;
  orderType?: number;
  reverseDateType?: number | null;
  startDateCalc?: number | null;
  orderClass?: string | null;
  billTag?: number | null;
  reportType?: number | null;
  forwardDateType?: number | null;
  delayDayType?: number | null;
  extensions?: Record<string, string[]>;
  designRevision?: number;
}

/** 生产流程主档编辑参数（仅提交有权差异字段） */
export interface ApsWorkflowUpdateDTO extends ApsWorkflowAddDTO {
  id: Id;
  version: number;
}

/** 批量删除生产流程主档定位配对项 */
export interface ApsWorkflowTargetDTO {
  id: Id;
  version: number;
}

/** 批量删除生产流程主档请求参数 */
export interface ApsWorkflowDeleteDTO {
  items: ApsWorkflowTargetDTO[];
}

/** 子流程节点写入项 */
export interface ApsWorkflowChildSaveDTO {
  id?: Id;
  nodeId?: Id;
  scheduleType?: number;
  sortOrder?: number;
  rowExtensions?: Record<string, string[]>;
}

/** 流程节点行写入项 */
export interface ApsWorkflowRowSaveDTO {
  id?: Id;
  clientKey?: string;
  nodeId?: Id;
  scheduleType?: number;
  sortOrder?: number;
  previousRowId?: Id | null;
  previousClientKey?: string;
  clearPreviousRow?: boolean;
  nextRowId?: Id | null;
  nextClientKey?: string;
  clearNextRow?: boolean;
  controlRowId?: Id | null;
  controlClientKey?: string;
  clearControlRow?: boolean;
  endFlag?: number;
  processGroupIds?: Id[];
  addedProcessGroupIds?: Id[];
  removedProcessGroupIds?: Id[];
  departmentIds?: Id[];
  addedDepartmentIds?: Id[];
  removedDepartmentIds?: Id[];
  rowExtensions?: Record<string, string[]>;
  children?: ApsWorkflowChildSaveDTO[];
  removedChildIds?: Id[];
}

/** 保存流程行及子流程节点差异请求参数 */
export interface ApsWorkflowSaveRowsDTO {
  workflowId: Id;
  version: number;
  designRevision?: number;
  rows: ApsWorkflowRowSaveDTO[];
}

/** 明确删除流程行或子流程节点请求参数 */
export interface ApsWorkflowDeleteRowsDTO {
  workflowId: Id;
  version: number;
  designRevision?: number;
  rowIds?: Id[];
  childIds?: Id[];
}

/** 流程节点相邻上下移排序请求参数 */
export interface ApsWorkflowSequenceDTO {
  workflowId: Id;
  version: number;
  rowId: Id;
  adjacentRowId: Id;
  direction: ApsWorkflowOrderDirection;
  query?: Pick<ApsWorkflowQueryDTO, 'nodeId' | 'nodeName' | 'headerFilters' | 'headerSort'>;
}

/** 推算参与周期节点写入项 */
export interface ApsWorkflowTermSaveDTO {
  id?: Id;
  workflowRowId?: Id;
  mode?: number;
  rowExtensions?: Record<string, string[]>;
}

/** 推算目标写入项 */
export interface ApsWorkflowCalcSaveDTO {
  id?: Id;
  startType?: number;
  startRowId?: Id | null;
  targetRowId?: Id;
  rowExtensions?: Record<string, string[]>;
  terms?: ApsWorkflowTermSaveDTO[];
  removedTermIds?: Id[];
}

/** 保存推算设置差异请求参数 */
export interface ApsWorkflowSaveCalculationsDTO {
  workflowId: Id;
  version: number;
  designRevision?: number;
  calculations?: ApsWorkflowCalcSaveDTO[];
  removedCalcIds?: Id[];
}

/** 生成默认推算缺失新目标动态字段补填项 */
export interface ApsWorkflowDefaultCalcSupplementDTO {
  startType: number;
  startRowId?: Id | null;
  targetRowId: Id;
  rowExtensions: Record<string, string[]>;
}

/** 生成默认推算缺失新参与项动态字段补填项 */
export interface ApsWorkflowDefaultTermSupplementDTO {
  startType: number;
  startRowId?: Id | null;
  targetRowId: Id;
  workflowRowId: Id;
  rowExtensions: Record<string, string[]>;
}

/** 生成默认推算请求参数 */
export interface ApsWorkflowRestoreDefaultsDTO {
  workflowId: Id;
  version: number;
  designRevision?: number;
  calculationSupplements?: ApsWorkflowDefaultCalcSupplementDTO[];
  termSupplements?: ApsWorkflowDefaultTermSupplementDTO[];
}

/** 生成默认推算缺失授权必填动态字段响应结构 */
export interface ApsWorkflowDefaultMissingCalcItem {
  startType: number;
  startRowId?: Id | null;
  startNodeName?: string | null;
  targetRowId: Id;
  targetNodeName?: string | null;
  missingFieldCodes: string[];
}

export interface ApsWorkflowDefaultMissingTermItem {
  startType: number;
  startRowId?: Id | null;
  startNodeName?: string | null;
  targetRowId: Id;
  targetNodeName?: string | null;
  workflowRowId: Id;
  workflowRowNodeName?: string | null;
  mode: number;
  missingFieldCodes: string[];
}

export interface ApsWorkflowDefaultMissingPayload {
  designRevision: number;
  missingCalculations?: ApsWorkflowDefaultMissingCalcItem[];
  missingTerms?: ApsWorkflowDefaultMissingTermItem[];
}

/** 共用流程图组件节点模型（同时兼容生产流程行与生产周期行） */
export interface WorkflowGraphNode {
  id: Id;
  nodeId?: Id;
  nodeName?: string | null;
  nodeType?: number | null;
  scheduleType?: number;
  sortOrder?: number;
  previousRowId?: Id | null;
  nextRowId?: Id | null;
  controlRowId?: Id | null;
  endFlag?: number;
  children?: unknown[];
  readyDays?: number | null;
  productionDays?: number | null;
  warningDays?: number | null;
  summaryDays?: number | null;
  diffDays?: number | null;
  pendingFlag?: boolean;
}
