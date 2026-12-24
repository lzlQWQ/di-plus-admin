/*
 * 工序分类树与工序档案管理端接口契约模型（Long -> Id，BigDecimal -> string | null）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { ProcessOrderDirection } from '../group/group-model';

/** 工序分类乐观锁目标定位参数 */
export interface ProcessCategoryTargetDTO {
  id: Id;
  version: number;
}

/** 工序分类树节点视图模型（无虚拟根，受字段权限裁剪） */
export interface ProcessCategoryVO {
  id: Id;
  version: number;
  parentId?: Id | null;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  sortOrder?: number | null;
  isSampleIe?: number | null;
  isSampleAddIe?: number | null;
  departmentIds?: Id[] | null;
  departmentNames?: string[] | null;
  itemIds?: Id[] | null;
  itemNames?: string[] | null;
  itemCategoryIds?: Id[] | null;
  itemCategoryNames?: string[] | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
  children?: ProcessCategoryVO[];
}

/** 工序分类新建请求体 */
export interface ProcessCategoryAddDTO {
  parentId?: Id | null;
  code?: string | null;
  name?: string | null;
  sortOrder?: number | null;
  isSampleIe?: number | null;
  isSampleAddIe?: number | null;
  departmentIds?: Id[] | null;
  itemIds?: Id[] | null;
  itemCategoryIds?: Id[] | null;
  remark?: string | null;
}

/** 工序分类编辑请求体 */
export interface ProcessCategoryUpdateDTO extends ProcessCategoryAddDTO {
  id: Id;
  version: number;
}

/** 工序分类同级上下移请求体 */
export interface ProcessCategoryOrderMoveDTO {
  id: Id;
  version: number;
  direction: ProcessOrderDirection;
}

/** 工序分类跨级移动请求体（顶级传 '0'） */
export interface ProcessCategoryMoveDTO {
  id: Id;
  version: number;
  targetParentId: Id;
}

/** 工序分类单条删除定位请求体 */
export interface ProcessCategoryActionDTO {
  id: Id;
  version: number;
}

/** 工序档案乐观锁目标定位参数 */
export interface ProcessOperationTargetDTO {
  id: Id;
  version: number;
}

/** 工序关联部位明细展示项（严格对齐后端 ProcessOperationPartItemVO） */
export interface ProcessOperationPartItemVO {
  id: Id;
  code?: string | null;
  name?: string | null;
  status?: number | null;
}

/** 工序档案 18 项生产可见布尔标志键名 */
export type ProcessOperationFlagKey =
  | 'isGroupLast'
  | 'isInspect'
  | 'isWholeBedComplete'
  | 'isWholeOrderComplete'
  | 'isCut'
  | 'isKeyOperation'
  | 'isFinalOperation'
  | 'isOffline'
  | 'isMatchingCut'
  | 'isDefaultOperation'
  | 'isKnitting'
  | 'isBigPackage'
  | 'isOnline'
  | 'isEditPrice'
  | 'isGstIssued'
  | 'hasVideo'
  | 'isSpecial'
  | 'isGenerateFabricOut';

/** 工序档案导出范围：当前分类及筛选 / 忽略左侧分类全量 */
export type ProcessOperationExportScope = 'CURRENT' | 'ALL';

/** 工序档案分页与导出查询参数（同时复用于部位右侧关联工序分页查询） */
export interface ProcessOperationQueryDTO extends PageParamModel {
  categoryId?: Id;
  includeChildren?: boolean;
  groupIds?: Id[];
  partId?: Id;
  code?: string;
  name?: string;
  status?: number;
  checkState?: number;
  scope?: ProcessOperationExportScope;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 工序档案下拉选项查询参数（GET /admin/process/operation/options） */
export interface ProcessOperationOptionQueryDTO {
  onlyEnabled?: boolean;
  groupId?: Id;
  excludeId?: Id;
}

/** 工序档案受控视图模型（BigDecimal 均按 string | null 建模，受控属性可选） */
export interface ProcessOperationVO {
  id: Id;
  version: number;
  categoryId?: Id | null;
  categoryCode?: string | null;
  categoryName?: string | null;
  groupId?: Id | null;
  groupCode?: string | null;
  groupName?: string | null;
  code?: string | null;
  autoCode?: number | null;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  operationMark?: string | null;
  partIds?: Id[] | null;
  partNames?: string[] | null;
  partItems?: ProcessOperationPartItemVO[] | null;
  benchmarkPrice?: string | null;
  operationPrice?: string | null;
  price?: string | null;
  dozenPrice?: string | null;
  workHours?: string | null;
  inputPriceType?: number | null;
  craft?: string | null;
  craftEn?: string | null;
  processDesc?: string | null;
  preOperationId?: Id | null;
  preOperationCode?: string | null;
  preOperationName?: string | null;
  sendType?: number | null;
  groupCompletion?: string | null;
  qtySource?: number | null;
  seamAllowance?: string | null;
  usingNeedle?: number | null;
  needleCount?: string | null;
  upperBottomThread?: string | null;
  isGroupLast?: number | null;
  isInspect?: number | null;
  isWholeBedComplete?: number | null;
  isWholeOrderComplete?: number | null;
  isCut?: number | null;
  isKeyOperation?: number | null;
  isFinalOperation?: number | null;
  isOffline?: number | null;
  isMatchingCut?: number | null;
  isDefaultOperation?: number | null;
  isKnitting?: number | null;
  isBigPackage?: number | null;
  isOnline?: number | null;
  isEditPrice?: number | null;
  isGstIssued?: number | null;
  hasVideo?: number | null;
  isSpecial?: number | null;
  isGenerateFabricOut?: number | null;
  sortOrder?: number | null;
  status?: number | null;
  checkState?: number | null;
  checkBy?: Id | null;
  checkByName?: string | null;
  checkTime?: string | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 工序档案新建请求体（不含只读计算值 operationPrice 与审核信息） */
export interface ProcessOperationAddDTO {
  categoryId?: Id | null;
  groupId?: Id | null;
  code?: string | null;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  operationMark?: string | null;
  partIds?: Id[] | null;
  benchmarkPrice?: string | null;
  price?: string | null;
  dozenPrice?: string | null;
  workHours?: string | null;
  inputPriceType?: number | null;
  craft?: string | null;
  craftEn?: string | null;
  processDesc?: string | null;
  preOperationId?: Id | null;
  sendType?: number | null;
  groupCompletion?: string | null;
  qtySource?: number | null;
  seamAllowance?: string | null;
  usingNeedle?: number | null;
  needleCount?: string | null;
  upperBottomThread?: string | null;
  isGroupLast?: number | null;
  isInspect?: number | null;
  isWholeBedComplete?: number | null;
  isWholeOrderComplete?: number | null;
  isCut?: number | null;
  isKeyOperation?: number | null;
  isFinalOperation?: number | null;
  isOffline?: number | null;
  isMatchingCut?: number | null;
  isDefaultOperation?: number | null;
  isKnitting?: number | null;
  isBigPackage?: number | null;
  isOnline?: number | null;
  isEditPrice?: number | null;
  isGstIssued?: number | null;
  hasVideo?: number | null;
  isSpecial?: number | null;
  isGenerateFabricOut?: number | null;
  sortOrder?: number | null;
  remark?: string | null;
}

/** 工序档案编辑请求体（仅传定位与差异可改字段） */
export interface ProcessOperationUpdateDTO extends ProcessOperationAddDTO {
  id: Id;
  version: number;
}

/** 工序档案批量动作请求体（启停/审核/撤审/删除/移动分类/前置工序生成） */
export interface ProcessOperationBatchDTO {
  items?: ProcessOperationTargetDTO[];
  targetCategoryId?: Id;
  categoryId?: Id;
}

/** 工序档案同分类上下移请求体 */
export interface ProcessOperationOrderMoveDTO {
  id: Id;
  version: number;
  categoryId: Id;
  direction: ProcessOrderDirection;
  adjacentId?: Id;
  adjacentVersion?: number;
}

/** 工序档案 19 列同步导入行模型（全字符串原文） */
export interface ProcessOperationImportDTO extends Record<string, string> {
  categoryCode: string;
  groupCode: string;
  code: string;
  name: string;
  nameEn: string;
  nameTw: string;
  nameVi: string;
  nameJa: string;
  operationMark: string;
  benchmarkPrice: string;
  price: string;
  dozenPrice: string;
  workHours: string;
  partCodes: string;
  preOperationCode: string;
  craft: string;
  craftEn: string;
  processDesc: string;
  remark: string;
}

/** 工序分类/工序变更记录分页查询参数 */
export interface ProcessOperationLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 工序分类/工序受控变更摘要日志视图 */
export interface ProcessOperationLogVO {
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
