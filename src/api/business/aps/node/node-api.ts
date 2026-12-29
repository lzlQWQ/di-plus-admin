/*
 * 排产档案-生产节点管理端 REST 接口（对应后端 /admin/aps/node）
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
  ApsNodeAddDTO,
  ApsNodeDeleteDTO,
  ApsNodeOptionQueryDTO,
  ApsNodeQueryDTO,
  ApsNodeSequenceDTO,
  ApsNodeUpdateDTO,
  ApsNodeVO,
} from './node-model';

/** 生产节点管理端 REST 接口集合 */
export const apsNodeApi = {
  /** 分页查询生产节点列表 */
  queryPage: (params: ApsNodeQueryDTO): Promise<ResponseModel<PageResultModel<ApsNodeVO>>> =>
    getRequest('/admin/aps/node/page', params) as unknown as Promise<ResponseModel<PageResultModel<ApsNodeVO>>>,

  /** 查询单个生产节点详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ApsNodeVO>> =>
    getRequest(`/admin/aps/node/${toId(id)}`) as unknown as Promise<ResponseModel<ApsNodeVO>>,

  /** 查询生产节点下拉候选选项 */
  queryOptions: (params?: ApsNodeOptionQueryDTO): Promise<ResponseModel<SelectOption[]>> =>
    getRequest('/admin/aps/node/options', params) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 新建生产节点，返回新建雪花主键 ID */
  create: (data: ApsNodeAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/aps/node', data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑生产节点（仅提交有权差异字段） */
  update: (data: ApsNodeUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/node', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量逻辑删除生产节点 */
  remove: (data: ApsNodeDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/aps/node', data) as unknown as Promise<ResponseModel<void>>,

  /** 相邻上下移调整生产节点序号 */
  moveOrder: (data: ApsNodeSequenceDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/aps/node/sequence', data) as unknown as Promise<ResponseModel<void>>,

  /** 按当前完整筛选与排序条件跨页全量导出生产节点 Excel */
  exportExcel: (params: ApsNodeQueryDTO): Promise<void> =>
    getDownload('/admin/aps/node/exports', params) as Promise<void>,
};
