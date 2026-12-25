/*
 * 套装部位档案管理端 REST 接口（对应后端 /admin/product/suit-part）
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
  ProductSuitPartAddDTO,
  ProductSuitPartBatchDeleteDTO,
  ProductSuitPartLogQueryDTO,
  ProductSuitPartLogVO,
  ProductSuitPartQueryDTO,
  ProductSuitPartUpdateDTO,
  ProductSuitPartVO,
} from './suit-part-model';

const BASE = '/admin/product/suit-part';

/** 套装部位档案管理端 REST 接口集合 */
export const productSuitPartApi = {
  /** 分页查询套装部位档案 */
  queryPage: (params: ProductSuitPartQueryDTO): Promise<ResponseModel<PageResultModel<ProductSuitPartVO>>> =>
    getRequest(`${BASE}/page`, params) as unknown as Promise<ResponseModel<PageResultModel<ProductSuitPartVO>>>,

  /** 查询单个套装部位档案详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ProductSuitPartVO>> =>
    getRequest(`${BASE}/${toId(id)}`) as unknown as Promise<ResponseModel<ProductSuitPartVO>>,

  /** 新建套装部位档案，返回新建主键 ID */
  create: (data: ProductSuitPartAddDTO): Promise<ResponseModel<Id>> =>
    postRequest(BASE, data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑套装部位档案（仅提交差异字段） */
  update: (data: ProductSuitPartUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest(BASE, data) as unknown as Promise<ResponseModel<void>>,

  /** 批量逻辑删除套装部位档案（带乐观锁版本号） */
  remove: (data: ProductSuitPartBatchDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest(BASE, data) as unknown as Promise<ResponseModel<void>>,

  /** 按当前筛选排序跨页全量导出套装部位档案 Excel */
  exportExcel: (params: ProductSuitPartQueryDTO): Promise<void> =>
    getDownload(`${BASE}/exports`, params) as Promise<void>,

  /** 查询套装部位档案平铺下拉选项 */
  queryOptions: (): Promise<ResponseModel<SelectOption[]>> =>
    getRequest(`${BASE}/options`) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 分页查询指定套装部位档案的受控变更记录 */
  queryLogs: (id: IdInput, params: ProductSuitPartLogQueryDTO): Promise<ResponseModel<PageResultModel<ProductSuitPartLogVO>>> =>
    getRequest(`${BASE}/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<ProductSuitPartLogVO>>>,
};
