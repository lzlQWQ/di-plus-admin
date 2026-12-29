/*
 * 排产档案-生产流程管理端 REST 接口（对应后端 /admin/aps/workflow）
 *
 * @author lzl
 * @since 2026-12-28
 */
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SelectOption } from '/@/types/select-option';
import type {
  ApsWorkflowAddDTO,
  ApsWorkflowDeleteDTO,
  ApsWorkflowDeleteRowsDTO,
  ApsWorkflowOptionQueryDTO,
  ApsWorkflowQueryDTO,
  ApsWorkflowRestoreDefaultsDTO,
  ApsWorkflowSaveCalculationsDTO,
  ApsWorkflowSaveRowsDTO,
  ApsWorkflowSequenceDTO,
  ApsWorkflowUpdateDTO,
  ApsWorkflowVO,
} from './workflow-model';

/** 生产流程管理端 REST 接口集合 */
export const apsWorkflowApi = {
  /** 分页查询生产流程主档列表 */
  queryPage: (params: ApsWorkflowQueryDTO): Promise<ResponseModel<PageResultModel<ApsWorkflowVO>>> =>
    getRequest('/admin/aps/workflow/page', params) as unknown as Promise<ResponseModel<PageResultModel<ApsWorkflowVO>>>,

  /** 查询单个生产流程主档详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ApsWorkflowVO>> =>
    getRequest(`/admin/aps/workflow/${toId(id)}`) as unknown as Promise<ResponseModel<ApsWorkflowVO>>,

  /** 查询生产流程下拉候选选项 */
  queryOptions: (params?: ApsWorkflowOptionQueryDTO): Promise<ResponseModel<SelectOption[]>> =>
    getRequest('/admin/aps/workflow/options', params) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 新建生产流程主档，返回雪花主键 ID */
  create: (data: ApsWorkflowAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/aps/workflow', data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑生产流程主档（仅提交有权差异字段） */
  update: (data: ApsWorkflowUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/workflow', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量逻辑删除生产流程主档 */
  remove: (data: ApsWorkflowDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/aps/workflow', data) as unknown as Promise<ResponseModel<void>>,

  /** 查询指定生产流程的节点行列表及父版本 */
  queryRows: (id: IdInput, params?: Pick<ApsWorkflowQueryDTO, 'nodeId' | 'nodeName'>): Promise<ResponseModel<ApsWorkflowVO>> =>
    getRequest(`/admin/aps/workflow/${toId(id)}/rows`, params) as unknown as Promise<ResponseModel<ApsWorkflowVO>>,

  /** 保存流程节点行及子流程节点差异 */
  saveRows: (data: ApsWorkflowSaveRowsDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/workflow/rows', data) as unknown as Promise<ResponseModel<void>>,

  /** 明确删除流程行或子流程节点 */
  deleteRows: (data: ApsWorkflowDeleteRowsDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/aps/workflow/rows', data) as unknown as Promise<ResponseModel<void>>,

  /** 相邻上下移调整流程节点序号 */
  moveOrder: (data: ApsWorkflowSequenceDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/workflow/sequence', data) as unknown as Promise<ResponseModel<void>>,

  /** 查询指定生产流程的推算设置及父版本 */
  queryCalculations: (
    id: IdInput,
    params?: Pick<ApsWorkflowQueryDTO, 'startType' | 'startRowId'>
  ): Promise<ResponseModel<ApsWorkflowVO>> =>
    getRequest(`/admin/aps/workflow/${toId(id)}/calculations`, params) as unknown as Promise<ResponseModel<ApsWorkflowVO>>,

  /** 保存推算目标与参与周期节点差异 */
  saveCalculations: (data: ApsWorkflowSaveCalculationsDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/workflow/calculations', data) as unknown as Promise<ResponseModel<void>>,

  /** 按全序生成默认推算（支持带设计版本补填新行动态值） */
  restoreDefaults: (data: ApsWorkflowRestoreDefaultsDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/workflow/calculation-defaults', data) as unknown as Promise<ResponseModel<void>>,

  /** 导出当前选中生产流程的节点列表 Excel */
  exportExcel: (params: ApsWorkflowQueryDTO): Promise<void> =>
    getDownload('/admin/aps/workflow/exports', params) as Promise<void>,
};
