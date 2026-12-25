/*
 * 工艺说明分类与工艺说明管理端 REST 接口（对应 /admin/product/craft-category 与 /admin/product/craft）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { AxiosResponse } from 'axios';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SelectOption } from '/@/types/select-option';
import type {
  ProductCraftAddDTO,
  ProductCraftBatchDeleteDTO,
  ProductCraftCategoryAddDTO,
  ProductCraftCategoryDeleteDTO,
  ProductCraftCategoryMoveDTO,
  ProductCraftCategorySortDTO,
  ProductCraftCategoryUpdateDTO,
  ProductCraftCategoryVO,
  ProductCraftLogQueryDTO,
  ProductCraftLogVO,
  ProductCraftQueryDTO,
  ProductCraftUpdateDTO,
  ProductCraftVO,
} from './craft-model';

const CATEGORY_BASE = '/admin/product/craft-category';
const BASE = '/admin/product/craft';

/** 工艺说明分类管理端 REST 接口集合 */
export const productCraftCategoryApi = {
  /** 查询全量未删除工艺说明分类树 */
  queryTree: (params?: { keyword?: string }): Promise<ResponseModel<ProductCraftCategoryVO[]>> =>
    getRequest(`${CATEGORY_BASE}/tree`, params) as unknown as Promise<ResponseModel<ProductCraftCategoryVO[]>>,

  /** 新建工艺说明分类，返回新建主键 ID */
  create: (data: ProductCraftCategoryAddDTO): Promise<ResponseModel<Id>> =>
    postRequest(CATEGORY_BASE, data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑工艺说明分类（仅提交差异字段） */
  update: (data: ProductCraftCategoryUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest(CATEGORY_BASE, data) as unknown as Promise<ResponseModel<void>>,

  /** 工艺说明分类同级上移/下移 */
  sort: (data: ProductCraftCategorySortDTO): Promise<ResponseModel<void>> =>
    putRequest(`${CATEGORY_BASE}/sort`, data) as unknown as Promise<ResponseModel<void>>,

  /** 工艺说明分类跨级移动 */
  move: (data: ProductCraftCategoryMoveDTO): Promise<ResponseModel<void>> =>
    putRequest(`${CATEGORY_BASE}/move`, data) as unknown as Promise<ResponseModel<void>>,

  /** 单条逻辑删除工艺说明分类 */
  remove: (data: ProductCraftCategoryDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest(CATEGORY_BASE, data) as unknown as Promise<ResponseModel<void>>,
};

/** 工艺说明管理端 REST 接口集合 */
export const productCraftApi = {
  /** 分页查询工艺说明（选中分类展开全部子孙分类） */
  queryPage: (params: ProductCraftQueryDTO): Promise<ResponseModel<PageResultModel<ProductCraftVO>>> =>
    getRequest(`${BASE}/page`, params) as unknown as Promise<ResponseModel<PageResultModel<ProductCraftVO>>>,

  /** 查询单个工艺说明详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ProductCraftVO>> =>
    getRequest(`${BASE}/${toId(id)}`) as unknown as Promise<ResponseModel<ProductCraftVO>>,

  /** 新建工艺说明，返回新建主键 ID */
  create: (data: ProductCraftAddDTO): Promise<ResponseModel<Id>> =>
    postRequest(BASE, data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑工艺说明（仅提交差异字段） */
  update: (data: ProductCraftUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest(BASE, data) as unknown as Promise<ResponseModel<void>>,

  /** 批量逻辑删除工艺说明 */
  remove: (data: ProductCraftBatchDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest(BASE, data) as unknown as Promise<ResponseModel<void>>,

  /** 经受控流式接口读取受保护文件二进制内容，供前端 Blob 预览（必须配合 revokeObjectURL 释放） */
  fetchFileContent: async (fileId: IdInput): Promise<Blob> => {
    const response = (await getRequest(`${BASE}/files/${toId(fileId)}/content`, undefined, {
      responseType: 'blob',
    })) as unknown as AxiosResponse<Blob>;
    return response.data;
  },

  /** 经受控流式接口触发附件下载 */
  downloadFile: (fileId: IdInput): Promise<void> =>
    getDownload(`${BASE}/files/${toId(fileId)}/content`, { download: true }) as Promise<void>,

  /** 按当前选中分类与筛选排序跨页全量导出工艺说明 Excel */
  exportExcel: (params: ProductCraftQueryDTO): Promise<void> =>
    getDownload(`${BASE}/exports`, params) as Promise<void>,

  /** 查询工艺说明平铺下拉选项 */
  queryOptions: (): Promise<ResponseModel<SelectOption[]>> =>
    getRequest(`${BASE}/options`) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 分页查询指定工艺说明的受控变更记录 */
  queryLogs: (id: IdInput, params: ProductCraftLogQueryDTO): Promise<ResponseModel<PageResultModel<ProductCraftLogVO>>> =>
    getRequest(`${BASE}/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<ProductCraftLogVO>>>,
};
