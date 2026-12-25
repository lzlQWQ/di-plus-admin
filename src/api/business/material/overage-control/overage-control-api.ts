/*
 * 物料超数控制管理端 REST 接口与 15 列 Excel 导入适配（对应后端 /admin/material/overage-control）
 *
 * @author lzl
 * @since 2026-12-24
 */
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ExcelImportApi, ExcelImportResultVO, ExcelImportRowDTO } from '/@/components/support/excel-import/types';
import type {
  MaterialOverageControlActionDTO,
  MaterialOverageControlBatchSaveDTO,
  MaterialOverageControlImportDTO,
  MaterialOverageControlLogQueryDTO,
  MaterialOverageControlLogVO,
  MaterialOverageControlQueryDTO,
  MaterialOverageControlVO,
  MaterialOverageSupplierQueryDTO,
  MaterialOverageSupplierVO,
} from './overage-control-model';

/** 物料超数控制管理端 REST 接口集合 */
export const materialOverageControlApi = {
  /** 分页查询「供应商」模式下的左侧供应商列表 */
  querySupplierPage: (params: MaterialOverageSupplierQueryDTO): Promise<ResponseModel<PageResultModel<MaterialOverageSupplierVO>>> =>
    getRequest('/admin/material/overage-control/suppliers/page', params) as unknown as Promise<
      ResponseModel<PageResultModel<MaterialOverageSupplierVO>>
    >,

  /** 分页查询右侧物料超数控制规则列表 */
  queryPage: (params: MaterialOverageControlQueryDTO): Promise<ResponseModel<PageResultModel<MaterialOverageControlVO>>> =>
    getRequest('/admin/material/overage-control/page', params) as unknown as Promise<ResponseModel<PageResultModel<MaterialOverageControlVO>>>,

  /** 批量保存物料超数控制规则（仅新增与修改，不含删除） */
  saveBatch: (data: MaterialOverageControlBatchSaveDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/material/overage-control/batch', data) as unknown as Promise<ResponseModel<void>>,

  /** 独立确认批量逻辑删除待审核规则 */
  remove: (data: MaterialOverageControlActionDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/material/overage-control', data) as unknown as Promise<ResponseModel<void>>,

  /** 单条或批量审核规则 */
  audit: (data: MaterialOverageControlActionDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/material/overage-control/audit', data) as unknown as Promise<ResponseModel<void>>,

  /** 单条或批量撤消审核规则 */
  unaudit: (data: MaterialOverageControlActionDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/material/overage-control/unaudit', data) as unknown as Promise<ResponseModel<void>>,

  /** 下载 15 列物料超数控制 Excel 导入模板 */
  downloadImportTemplate: (): Promise<void> =>
    getDownload('/admin/material/overage-control/import-template') as Promise<void>,

  /** 上传 15 列 Excel 并整批校验落库 */
  importExcel: (file: File): Promise<ResponseModel<ExcelImportResultVO<MaterialOverageControlImportDTO>>> => {
    const formData = new FormData();
    formData.append('file', file);
    return postRequest('/admin/material/overage-control/imports/excel', formData) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<MaterialOverageControlImportDTO>>
    >;
  },

  /** 提交修正后的全部 15 列导入行并重新校验落库 */
  importRows: (
    rows: ExcelImportRowDTO<MaterialOverageControlImportDTO>[]
  ): Promise<ResponseModel<ExcelImportResultVO<MaterialOverageControlImportDTO>>> =>
    postRequest('/admin/material/overage-control/imports', { rows }) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<MaterialOverageControlImportDTO>>
    >,

  /** 按当前筛选排序跨页全量导出 Excel */
  exportExcel: (params: MaterialOverageControlQueryDTO): Promise<void> =>
    getDownload('/admin/material/overage-control/exports', params) as Promise<void>,

  /** 分页查询单条规则受控变更记录 */
  queryLogs: (id: Id, params: MaterialOverageControlLogQueryDTO): Promise<ResponseModel<PageResultModel<MaterialOverageControlLogVO>>> =>
    getRequest(`/admin/material/overage-control/${id}/logs`, params) as unknown as Promise<
      ResponseModel<PageResultModel<MaterialOverageControlLogVO>>
    >,
};

/** 公共 ExcelImport 组件适配器：物料超数控制 15 列同步导入 */
export const materialOverageControlImportApi: ExcelImportApi<MaterialOverageControlImportDTO> = {
  downloadTemplate: () => materialOverageControlApi.downloadImportTemplate(),
  importExcel: async (file: File) => (await materialOverageControlApi.importExcel(file)).data,
  importRows: async (rows: ExcelImportRowDTO<MaterialOverageControlImportDTO>[]) =>
    (await materialOverageControlApi.importRows(rows)).data,
};
