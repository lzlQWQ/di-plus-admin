/*
 * 部位档案管理端 REST 接口（对应后端 /admin/process/part）
 *
 * @author lzl
 * @since 2026-12-24
 */
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SelectOption } from '/@/types/select-option';
import type { ExcelImportApi, ExcelImportResultVO, ExcelImportRowDTO } from '/@/components/support/excel-import/types';
import type {
  ProcessPartAddDTO,
  ProcessPartBatchDTO,
  ProcessPartImportDTO,
  ProcessPartLogQueryDTO,
  ProcessPartLogVO,
  ProcessPartMoveDTO,
  ProcessPartOptionQueryDTO,
  ProcessPartOrderMoveDTO,
  ProcessPartQueryDTO,
  ProcessPartUpdateDTO,
  ProcessPartVO,
} from './part-model';

/** 部位档案管理端 REST 接口集合 */
export const processPartApi = {
  /** 按部位类型查询多级部位树 */
  queryTree: (params: ProcessPartQueryDTO): Promise<ResponseModel<ProcessPartVO[]>> =>
    getRequest('/admin/process/part/tree', params) as unknown as Promise<ResponseModel<ProcessPartVO[]>>,

  /** 查询单个部位详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<ProcessPartVO>> =>
    getRequest(`/admin/process/part/${toId(id)}`) as unknown as Promise<ResponseModel<ProcessPartVO>>,

  /** 新建部位档案，返回新建主键 ID */
  create: (data: ProcessPartAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/process/part', data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑部位档案（仅提交差异字段） */
  update: (data: ProcessPartUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/part', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量启用部位档案 */
  enable: (data: ProcessPartBatchDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/part/enable', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量停用部位档案 */
  disable: (data: ProcessPartBatchDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/part/disable', data) as unknown as Promise<ResponseModel<void>>,

  /** 同类型同级上移/下移 */
  moveOrder: (data: ProcessPartOrderMoveDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/part/move-order', data) as unknown as Promise<ResponseModel<void>>,

  /** 同类型跨级移动 */
  move: (data: ProcessPartMoveDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/process/part/move', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量逻辑删除部位档案 */
  remove: (data: ProcessPartBatchDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/process/part', data) as unknown as Promise<ResponseModel<void>>,

  /** 下载部位档案 11 列导入模板 */
  downloadImportTemplate: (): Promise<void> => getDownload('/admin/process/part/import-template') as Promise<void>,

  /** 上传部位档案 11 列 Excel 并整批校验落库 */
  importExcel: (file: File): Promise<ResponseModel<ExcelImportResultVO<ProcessPartImportDTO>>> => {
    const formData = new FormData();
    formData.append('file', file);
    return postRequest('/admin/process/part/imports/excel', formData) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<ProcessPartImportDTO>>
    >;
  },

  /** 提交修正后的全部 11 列部位导入行并重新整批校验落库 */
  importRows: (rows: ExcelImportRowDTO<ProcessPartImportDTO>[]): Promise<ResponseModel<ExcelImportResultVO<ProcessPartImportDTO>>> =>
    postRequest('/admin/process/part/imports', { rows }) as unknown as Promise<ResponseModel<ExcelImportResultVO<ProcessPartImportDTO>>>,

  /** 按当前部位类型与筛选树形展平全量导出 */
  exportExcel: (params: ProcessPartQueryDTO): Promise<void> =>
    getDownload('/admin/process/part/exports', params) as Promise<void>,

  /** 查询部位档案平铺下拉选项 */
  queryOptions: (params?: ProcessPartOptionQueryDTO): Promise<ResponseModel<SelectOption[]>> =>
    getRequest('/admin/process/part/options', params) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 分页查询指定部位的受控变更记录 */
  queryLogs: (id: IdInput, params: ProcessPartLogQueryDTO): Promise<ResponseModel<PageResultModel<ProcessPartLogVO>>> =>
    getRequest(`/admin/process/part/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<ProcessPartLogVO>>>,
};

/** 公共 ExcelImport 适配：部位档案 11 列同步导入 */
export const processPartImportApi: ExcelImportApi<ProcessPartImportDTO> = {
  downloadTemplate: () => processPartApi.downloadImportTemplate(),
  importExcel: async (file: File) => (await processPartApi.importExcel(file)).data,
  importRows: async (rows: ExcelImportRowDTO<ProcessPartImportDTO>[]) => (await processPartApi.importRows(rows)).data,
};
