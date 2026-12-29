/*
 * 外发工序管理端 REST 接口（对应后端 /admin/process/outsource）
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
  ProcessOutsourceActionDTO,
  ProcessOutsourceAddDTO,
  ProcessOutsourceLogQueryDTO,
  ProcessOutsourceLogVO,
  ProcessOutsourceOptionQueryDTO,
  ProcessOutsourceQueryDTO,
  ProcessOutsourceSwitchDTO,
  ProcessOutsourceUpdateDTO,
  ProcessOutsourceVO,
} from './outsource-model';

/** 外发工序管理端 REST 接口集合 */
export const processOutsourceApi = {
  /** 分页查询外发工序列表 */
  queryPage: (params: ProcessOutsourceQueryDTO): Promise<ResponseModel<PageResultModel<ProcessOutsourceVO>>> =>
    getRequest('/admin/process/outsource/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProcessOutsourceVO>>>,

  /** 查询单个外发工序详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ProcessOutsourceVO>> =>
    getRequest(`/admin/process/outsource/${toId(id)}`) as unknown as Promise<ResponseModel<ProcessOutsourceVO>>,

  /** 新建外发工序，返回新建主键 ID */
  create: (data: ProcessOutsourceAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/process/outsource', data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑外发工序（仅提交差异字段） */
  update: (data: ProcessOutsourceUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/outsource', data) as unknown as Promise<ResponseModel<void>>,

  /** 列表行内白名单 4 项开关原子更新（返回更新后版本号） */
  switchField: (data: ProcessOutsourceSwitchDTO): Promise<ResponseModel<number | { version: number }>> =>
    putRequest('/admin/process/outsource/switch', data) as unknown as Promise<ResponseModel<number | { version: number }>>,

  /** 批量逻辑删除外发工序 */
  remove: (data: ProcessOutsourceActionDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/process/outsource', data) as unknown as Promise<ResponseModel<void>>,

  /** 按当前加工类型与筛选条件跨页全量导出外发工序 Excel */
  exportExcel: (params: ProcessOutsourceQueryDTO): Promise<void> =>
    getDownload('/admin/process/outsource/exports', params) as Promise<void>,

  /** 查询外发工序平铺下拉选项（支持加工类型、仅启用与交接点集合独立过滤） */
  queryOptions: (params?: ProcessOutsourceOptionQueryDTO): Promise<ResponseModel<SelectOption[]>> =>
    getRequest('/admin/process/outsource/options', params) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 只读查询加工厂分类专管字典选项（partner_factory_type） */
  queryFactoryTypeOptions: (): Promise<ResponseModel<SelectOption[]>> =>
    getRequest('/admin/process/outsource/factory-type-options') as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 分页查询指定外发工序的受控变更记录 */
  queryLogs: (id: IdInput, params: ProcessOutsourceLogQueryDTO): Promise<ResponseModel<PageResultModel<ProcessOutsourceLogVO>>> =>
    getRequest(`/admin/process/outsource/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<ProcessOutsourceLogVO>>>,
};
