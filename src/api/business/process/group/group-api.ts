/*
 * 工序组档案管理端 REST 接口（对应后端 /admin/process/group）
 *
 * @author lzl
 * @since 2026-12-24
 */
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SelectOption } from '/@/types/select-option';
import type {
  ProcessGroupActionDTO,
  ProcessGroupAddDTO,
  ProcessGroupLogQueryDTO,
  ProcessGroupLogVO,
  ProcessGroupOrderMoveDTO,
  ProcessGroupQueryDTO,
  ProcessGroupUpdateDTO,
  ProcessGroupVO,
} from './group-model';

/** 工序组档案管理端 REST 接口集合 */
export const processGroupApi = {
  /** 分页查询工序组档案 */
  queryPage: (params: ProcessGroupQueryDTO): Promise<ResponseModel<PageResultModel<ProcessGroupVO>>> =>
    getRequest('/admin/process/group/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProcessGroupVO>>>,

  /** 查询单个工序组详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ProcessGroupVO>> =>
    getRequest(`/admin/process/group/${toId(id)}`) as unknown as Promise<ResponseModel<ProcessGroupVO>>,

  /** 新建工序组，返回新建主键 ID */
  create: (data: ProcessGroupAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/process/group', data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑工序组（仅提交差异字段） */
  update: (data: ProcessGroupUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/group', data) as unknown as Promise<ResponseModel<void>>,

  /** 默认排序下同级上移/下移 */
  moveOrder: (data: ProcessGroupOrderMoveDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/group/move-order', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量逻辑删除工序组 */
  remove: (data: ProcessGroupActionDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/process/group', data) as unknown as Promise<ResponseModel<void>>,

  /** 按当前筛选条件跨页全量导出工序组 Excel */
  exportExcel: (params: ProcessGroupQueryDTO): Promise<void> =>
    getDownload('/admin/process/group/exports', params) as Promise<void>,

  /** 查询工序组平铺下拉选项（按字段查看权拼接，无权回退 ID） */
  queryOptions: (): Promise<ResponseModel<SelectOption[]>> =>
    getRequest('/admin/process/group/options') as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 分页查询指定工序组的受控变更记录 */
  queryLogs: (id: IdInput, params: ProcessGroupLogQueryDTO): Promise<ResponseModel<PageResultModel<ProcessGroupLogVO>>> =>
    getRequest(`/admin/process/group/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<ProcessGroupLogVO>>>,
};
