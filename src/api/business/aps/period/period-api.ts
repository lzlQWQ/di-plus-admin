/*
 * 排产档案-生产周期管理端 REST 接口（对应后端 /admin/aps/period）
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
  ApsPeriodAddDTO,
  ApsPeriodDeleteDTO,
  ApsPeriodOptionQueryDTO,
  ApsPeriodQueryDTO,
  ApsPeriodSaveRowsDTO,
  ApsPeriodStatusDTO,
  ApsPeriodUpdateDTO,
  ApsPeriodVO,
} from './period-model';

/** 查询周期节点明细的可选筛选与订单展开参数 */
export type ApsPeriodRowQueryParams = Pick<ApsPeriodQueryDTO, 'nodeId' | 'nodeName' | 'forOrder'>;

/** 生产周期管理端 REST 接口集合 */
export const apsPeriodApi = {
  /** 分页查询生产周期主档列表 */
  queryPage: (params: ApsPeriodQueryDTO): Promise<ResponseModel<PageResultModel<ApsPeriodVO>>> =>
    getRequest('/admin/aps/period/page', params) as unknown as Promise<ResponseModel<PageResultModel<ApsPeriodVO>>>,

  /** 查询单个生产周期主档详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ApsPeriodVO>> =>
    getRequest(`/admin/aps/period/${toId(id)}`) as unknown as Promise<ResponseModel<ApsPeriodVO>>,

  /** 查询生产周期下拉候选选项（支持 orderType、onlyEnabled、name 过滤） */
  queryOptions: (params?: ApsPeriodOptionQueryDTO): Promise<ResponseModel<SelectOption[]>> =>
    getRequest('/admin/aps/period/options', params) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 新建生产周期主档并按流程初始化周期参数，返回雪花主键 ID */
  create: (data: ApsPeriodAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/aps/period', data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑生产周期主档（仅提交有权差异字段与分类增删差异） */
  update: (data: ApsPeriodUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/period', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量逻辑删除生产周期主档 */
  remove: (data: ApsPeriodDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/aps/period', data) as unknown as Promise<ResponseModel<void>>,

  /**
   * 查询指定生产周期的节点明细与子流程参数（含父版本与流程版本；forOrder=true 返回订单候选投影）。
   * 兼容 (id, params) 与 ({ periodId, ...params }) 两种调用形态。
   */
  queryRows: (
    idOrParams: IdInput | ({ periodId: IdInput } & ApsPeriodRowQueryParams),
    params?: ApsPeriodRowQueryParams
  ): Promise<ResponseModel<ApsPeriodVO>> => {
    if (typeof idOrParams === 'object' && idOrParams !== null && 'periodId' in idOrParams) {
      const { periodId, ...rest } = idOrParams;
      return getRequest(`/admin/aps/period/${toId(periodId)}/rows`, rest) as unknown as Promise<ResponseModel<ApsPeriodVO>>;
    }
    return getRequest(`/admin/aps/period/${toId(idOrParams)}/rows`, params) as unknown as Promise<ResponseModel<ApsPeriodVO>>;
  },

  /** 保存周期节点参数及类型 7 子流程子节点参数 */
  saveRows: (data: ApsPeriodSaveRowsDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/period/rows', data) as unknown as Promise<ResponseModel<void>>,

  /** 启用或禁用生产周期 */
  changeStatus: (data: ApsPeriodStatusDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/period/status', data) as unknown as Promise<ResponseModel<void>>,

  /** 导出当前选中生产周期的节点列表 Excel */
  exportExcel: (params: ApsPeriodQueryDTO): Promise<void> =>
    getDownload('/admin/aps/period/exports', params) as Promise<void>,
};
