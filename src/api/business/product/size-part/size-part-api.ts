/*
 * 尺寸部位分类与尺寸部位档案管理端 REST 接口（对应 /admin/product/size-part-category 与 /admin/product/size-part）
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
import type { ExcelImportApi, ExcelImportResultVO, ExcelImportRowDTO } from '/@/components/support/excel-import/types';
import type {
  ProductSizePartBatchSaveDTO,
  ProductSizePartCategoryAddDTO,
  ProductSizePartCategoryDeleteDTO,
  ProductSizePartCategoryMoveDTO,
  ProductSizePartCategorySortDTO,
  ProductSizePartCategoryUpdateDTO,
  ProductSizePartCategoryVO,
  ProductSizePartDeleteDTO,
  ProductSizePartImportDTO,
  ProductSizePartLogQueryDTO,
  ProductSizePartLogVO,
  ProductSizePartMatrixQueryDTO,
  ProductSizePartMatrixVO,
  ProductSizePartMoveDTO,
  ProductSizePartOptionQueryDTO,
  ProductSizePartQueryDTO,
  ProductSizePartSortDTO,
  ProductSizePartStatusDTO,
  ProductSizePartVO,
} from './size-part-model';

const CATEGORY_BASE = '/admin/product/size-part-category';
const BASE = '/admin/product/size-part';

/** 尺寸部位分类管理端 REST 接口集合 */
export const productSizePartCategoryApi = {
  /** 查询全量未删除尺寸部位分类树 */
  queryTree: (params?: { keyword?: string }): Promise<ResponseModel<ProductSizePartCategoryVO[]>> =>
    getRequest(`${CATEGORY_BASE}/tree`, params) as unknown as Promise<ResponseModel<ProductSizePartCategoryVO[]>>,

  /** 新建尺寸部位分类，返回新建主键 ID */
  create: (data: ProductSizePartCategoryAddDTO): Promise<ResponseModel<Id>> =>
    postRequest(CATEGORY_BASE, data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑尺寸部位分类（仅提交差异字段） */
  update: (data: ProductSizePartCategoryUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest(CATEGORY_BASE, data) as unknown as Promise<ResponseModel<void>>,

  /** 尺寸部位分类同级上移/下移 */
  sort: (data: ProductSizePartCategorySortDTO): Promise<ResponseModel<void>> =>
    putRequest(`${CATEGORY_BASE}/sort`, data) as unknown as Promise<ResponseModel<void>>,

  /** 尺寸部位分类跨级移动 */
  move: (data: ProductSizePartCategoryMoveDTO): Promise<ResponseModel<void>> =>
    putRequest(`${CATEGORY_BASE}/move`, data) as unknown as Promise<ResponseModel<void>>,

  /** 单条逻辑删除尺寸部位分类 */
  remove: (data: ProductSizePartCategoryDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest(CATEGORY_BASE, data) as unknown as Promise<ResponseModel<void>>,
};

/** 尺寸部位档案管理端 REST 接口集合 */
export const productSizePartApi = {
  /** 汇总分页查询全部分类尺寸部位（未选定具体分类时） */
  queryPage: (params: ProductSizePartQueryDTO): Promise<ResponseModel<PageResultModel<ProductSizePartVO>>> =>
    getRequest(`${BASE}/page`, params) as unknown as Promise<ResponseModel<PageResultModel<ProductSizePartVO>>>,

  /** 查询指定分类下的可编辑动态尺码矩阵 */
  queryMatrix: (params: ProductSizePartMatrixQueryDTO): Promise<ResponseModel<ProductSizePartMatrixVO>> =>
    getRequest(`${BASE}/matrix`, params) as unknown as Promise<ResponseModel<ProductSizePartMatrixVO>>,

  /** 整分类单事务原子保存（分类基码/跳码配置 + 部位增改删 + 尺码/跳码明细） */
  saveBatch: (data: ProductSizePartBatchSaveDTO): Promise<ResponseModel<void>> =>
    putRequest(`${BASE}/batch`, data) as unknown as Promise<ResponseModel<void>>,

  /** 同分类内相邻行上移/下移 */
  sort: (data: ProductSizePartSortDTO): Promise<ResponseModel<void>> =>
    putRequest(`${BASE}/sort`, data) as unknown as Promise<ResponseModel<void>>,

  /** 批量启用或停用尺寸部位 */
  updateStatus: (data: ProductSizePartStatusDTO): Promise<ResponseModel<void>> =>
    putRequest(`${BASE}/status`, data) as unknown as Promise<ResponseModel<void>>,

  /** 批量跨分类移动尺寸部位 */
  move: (data: ProductSizePartMoveDTO): Promise<ResponseModel<void>> =>
    putRequest(`${BASE}/move`, data) as unknown as Promise<ResponseModel<void>>,

  /** 汇总列表独立批量逻辑删除尺寸部位 */
  remove: (data: ProductSizePartDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest(BASE, data) as unknown as Promise<ResponseModel<void>>,

  /** 经受控流式接口读取受保护正背面测量示意图或行内测量图 Blob */
  fetchFileContent: async (fileId: IdInput): Promise<Blob> => {
    const response = (await getRequest(`${BASE}/files/${toId(fileId)}/content`, undefined, {
      responseType: 'blob',
    })) as unknown as AxiosResponse<Blob>;
    return response.data;
  },

  /** 经受控流式接口触发受保护测量图下载 */
  downloadFile: (fileId: IdInput): Promise<void> =>
    getDownload(`${BASE}/files/${toId(fileId)}/content`, { download: true }) as Promise<void>,

  /** 下载尺寸部位 13 列同步导入模板 */
  downloadImportTemplate: (): Promise<void> => getDownload(`${BASE}/import-template`) as Promise<void>,

  /** 上传尺寸部位 13 列 Excel 并整批校验落库 */
  importExcel: (file: File): Promise<ResponseModel<ExcelImportResultVO<ProductSizePartImportDTO>>> => {
    const formData = new FormData();
    formData.append('file', file);
    return postRequest(`${BASE}/imports/excel`, formData) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<ProductSizePartImportDTO>>
    >;
  },

  /** 提交修正后的全部 13 列导入行并重新整批校验落库 */
  importRows: (
    rows: ExcelImportRowDTO<ProductSizePartImportDTO>[]
  ): Promise<ResponseModel<ExcelImportResultVO<ProductSizePartImportDTO>>> =>
    postRequest(`${BASE}/imports`, { rows }) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<ProductSizePartImportDTO>>
    >,

  /** 跨页全量导出尺寸部位（选中带尺码组分类时服务端动态追加授权尺码列） */
  exportExcel: (params: ProductSizePartQueryDTO): Promise<void> =>
    getDownload(`${BASE}/exports`, params) as Promise<void>,

  /** 查询尺寸部位平铺下拉选项（可选按分类过滤启用部位） */
  queryOptions: (params?: ProductSizePartOptionQueryDTO): Promise<ResponseModel<SelectOption[]>> =>
    getRequest(`${BASE}/options`, params) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 分页查询指定尺寸部位的受控变更记录 */
  queryLogs: (id: IdInput, params: ProductSizePartLogQueryDTO): Promise<ResponseModel<PageResultModel<ProductSizePartLogVO>>> =>
    getRequest(`${BASE}/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<ProductSizePartLogVO>>>,
};

/** 公共 ExcelImport 适配：尺寸部位档案 13 列同步导入 */
export const productSizePartImportApi: ExcelImportApi<ProductSizePartImportDTO> = {
  downloadTemplate: () => productSizePartApi.downloadImportTemplate(),
  importExcel: async (file: File) => (await productSizePartApi.importExcel(file)).data,
  importRows: async (rows: ExcelImportRowDTO<ProductSizePartImportDTO>[]) => (await productSizePartApi.importRows(rows)).data,
};
