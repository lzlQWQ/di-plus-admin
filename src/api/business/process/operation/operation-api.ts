/*
 * 工序分类树与工序档案管理端 REST 接口（对应后端 /admin/process/category 与 /admin/process/operation）
 *
 * @author lzl
 * @since 2026-12-24
 */
import { type SessionRequestConfig, deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SelectOption } from '/@/types/select-option';
import type { ExcelImportApi, ExcelImportResultVO, ExcelImportRowDTO } from '/@/components/support/excel-import/types';
import type {
  ProcessCategoryActionDTO,
  ProcessCategoryAddDTO,
  ProcessCategoryMoveDTO,
  ProcessCategoryOrderMoveDTO,
  ProcessCategoryUpdateDTO,
  ProcessCategoryVO,
  ProcessOperationAddDTO,
  ProcessOperationBatchDTO,
  ProcessOperationImportDTO,
  ProcessOperationLogQueryDTO,
  ProcessOperationLogVO,
  ProcessOperationOptionQueryDTO,
  ProcessOperationOrderMoveDTO,
  ProcessOperationQueryDTO,
  ProcessOperationUpdateDTO,
  ProcessOperationVO,
} from './operation-model';

/** 工序分类树管理端 REST 接口集合 */
export const processCategoryApi = {
  /** 查询工序分类完整无虚拟根树 */
  queryTree: (params?: { keyword?: string }): Promise<ResponseModel<ProcessCategoryVO[]>> =>
    getRequest('/admin/process/category/tree', params) as unknown as Promise<ResponseModel<ProcessCategoryVO[]>>,

  /** 查询单个工序分类详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ProcessCategoryVO>> =>
    getRequest(`/admin/process/category/${toId(id)}`) as unknown as Promise<ResponseModel<ProcessCategoryVO>>,

  /** 新建工序分类，返回新建主键 ID */
  create: (data: ProcessCategoryAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/process/category', data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑工序分类（仅提交差异字段） */
  update: (data: ProcessCategoryUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/category', data) as unknown as Promise<ResponseModel<void>>,

  /** 工序分类同级上移/下移 */
  moveOrder: (data: ProcessCategoryOrderMoveDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/category/move-order', data) as unknown as Promise<ResponseModel<void>>,

  /** 工序分类跨级移动 */
  move: (data: ProcessCategoryMoveDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/category/move', data) as unknown as Promise<ResponseModel<void>>,

  /** 单条逻辑删除工序分类 */
  remove: (data: ProcessCategoryActionDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/process/category', data) as unknown as Promise<ResponseModel<void>>,

  /** 分页查询指定工序分类的受控变更记录 */
  queryLogs: (id: IdInput, params: ProcessOperationLogQueryDTO): Promise<ResponseModel<PageResultModel<ProcessOperationLogVO>>> =>
    getRequest(`/admin/process/category/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<ProcessOperationLogVO>>>,
};

/** 工序档案管理端 REST 接口集合 */
export const processOperationApi = {
  /** 分页查询工序档案（同时复用于部位右侧关联工序分页反查） */
  queryPage: (params: ProcessOperationQueryDTO): Promise<ResponseModel<PageResultModel<ProcessOperationVO>>> =>
    getRequest('/admin/process/operation/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProcessOperationVO>>>,

  /** 查询单个工序档案详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ProcessOperationVO>> =>
    getRequest(`/admin/process/operation/${toId(id)}`) as unknown as Promise<ResponseModel<ProcessOperationVO>>,

  /** 新建工序档案，返回新建主键 ID */
  create: (data: ProcessOperationAddDTO, config?: SessionRequestConfig): Promise<ResponseModel<Id>> =>
    postRequest('/admin/process/operation', data, config) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑工序档案（仅提交差异字段） */
  update: (data: ProcessOperationUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/operation', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量启用工序档案 */
  enable: (data: Pick<ProcessOperationBatchDTO, 'items'>): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/operation/enable', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量停用工序档案 */
  disable: (data: Pick<ProcessOperationBatchDTO, 'items'>): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/operation/disable', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量审核工序档案 */
  audit: (data: Pick<ProcessOperationBatchDTO, 'items'>): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/operation/audit', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量撤销审核工序档案 */
  unaudit: (data: Pick<ProcessOperationBatchDTO, 'items'>): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/operation/unaudit', data) as unknown as Promise<ResponseModel<void>>,

  /** 同分类默认排序下上移/下移 */
  moveOrder: (data: ProcessOperationOrderMoveDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/operation/move-order', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量移动工序至目标分类 */
  moveCategory: (data: Pick<ProcessOperationBatchDTO, 'items' | 'targetCategoryId'>): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/operation/move-category', data) as unknown as Promise<ResponseModel<void>>,

  /** 选中分类按默认序批量生成前置工序 */
  generatePre: (data: Pick<ProcessOperationBatchDTO, 'categoryId' | 'items'>): Promise<ResponseModel<void>> =>
    postRequest('/admin/process/operation/generate-pre', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量逻辑删除工序档案 */
  remove: (data: Pick<ProcessOperationBatchDTO, 'items'>): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/process/operation', data) as unknown as Promise<ResponseModel<void>>,

  /** 下载工序档案 19 列导入模板 */
  downloadImportTemplate: (): Promise<void> => getDownload('/admin/process/operation/import-template') as Promise<void>,

  /** 上传工序档案 19 列 Excel 并整批校验落库 */
  importExcel: (file: File): Promise<ResponseModel<ExcelImportResultVO<ProcessOperationImportDTO>>> => {
    const formData = new FormData();
    formData.append('file', file);
    return postRequest('/admin/process/operation/imports/excel', formData) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<ProcessOperationImportDTO>>
    >;
  },

  /** 提交修正后的全部 19 列工序导入行并重新整批校验落库 */
  importRows: (
    rows: ExcelImportRowDTO<ProcessOperationImportDTO>[]
  ): Promise<ResponseModel<ExcelImportResultVO<ProcessOperationImportDTO>>> =>
    postRequest('/admin/process/operation/imports', { rows }) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<ProcessOperationImportDTO>>
    >,

  /** 跨页全量导出工序档案（scope=CURRENT 或 ALL） */
  exportExcel: (params: ProcessOperationQueryDTO): Promise<void> =>
    getDownload('/admin/process/operation/exports', params) as Promise<void>,

  /** 查询工序档案平铺下拉选项 */
  queryOptions: (params?: ProcessOperationOptionQueryDTO): Promise<ResponseModel<SelectOption[]>> =>
    getRequest('/admin/process/operation/options', params) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 分页查询指定工序档案的受控变更记录 */
  queryLogs: (id: IdInput, params: ProcessOperationLogQueryDTO): Promise<ResponseModel<PageResultModel<ProcessOperationLogVO>>> =>
    getRequest(`/admin/process/operation/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<ProcessOperationLogVO>>>,
};

/** 公共 ExcelImport 适配：工序档案 19 列同步导入 */
export const processOperationImportApi: ExcelImportApi<ProcessOperationImportDTO> = {
  downloadTemplate: () => processOperationApi.downloadImportTemplate(),
  importExcel: async (file: File) => (await processOperationApi.importExcel(file)).data,
  importRows: async (rows: ExcelImportRowDTO<ProcessOperationImportDTO>[]) => (await processOperationApi.importRows(rows)).data,
};
