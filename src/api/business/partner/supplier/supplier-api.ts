/*
 * 往来单位供应商档案管理端 REST 接口（全部固定挂载于 /admin/partner/supplier）
 *
 * @author lzl
 * @since 2026-12-23
 */
import { deleteRequest, getDownload, getRequest, postDownload, postRequest, putRequest } from '/@/lib/axios';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ExcelImportApi, ExcelImportResultVO, ExcelImportRowDTO } from '/@/components/support/excel-import/types';
import { toId, type Id, type IdInput } from '/@/types/id';
import type {
  PartnerConfigurationVO,
  PartnerLogQueryModel,
  PartnerLogVO,
  PartnerSupplierActionDTO,
  PartnerSupplierAddDTO,
  PartnerSupplierAttachmentDeleteDTO,
  PartnerSupplierAttachmentSaveDTO,
  PartnerSupplierAttachmentVO,
  PartnerSupplierExportDTO,
  PartnerSupplierImportRow,
  PartnerSupplierPayTypeDeleteDTO,
  PartnerSupplierPayTypeSaveDTO,
  PartnerSupplierPayTypeVO,
  PartnerSupplierQueryModel,
  PartnerSupplierUpdateDTO,
  PartnerSupplierVO,
  PartnerTranslationImportRow,
} from './supplier-model';

/** 供应商档案管理端接口集合 */
export const supplierApi = {
  /** 读取供应商页面生效配置与已确认的导入模板契约 */
  queryConfiguration: (): Promise<ResponseModel<PartnerConfigurationVO>> => {
    return getRequest('/admin/partner/supplier/configuration') as unknown as Promise<ResponseModel<PartnerConfigurationVO>>;
  },

  /** 分页查询供应商列表 */
  queryPage: (params: PartnerSupplierQueryModel): Promise<ResponseModel<PageResultModel<PartnerSupplierVO>>> => {
    return getRequest('/admin/partner/supplier/page', params) as unknown as Promise<ResponseModel<PageResultModel<PartnerSupplierVO>>>;
  },

  /** 查询单个供应商受控详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<PartnerSupplierVO>> => {
    return getRequest(`/admin/partner/supplier/${toId(id)}`) as unknown as Promise<ResponseModel<PartnerSupplierVO>>;
  },

  /** 新建供应商档案并返回主键 ID */
  create: (data: PartnerSupplierAddDTO): Promise<ResponseModel<Id>> => {
    return postRequest('/admin/partner/supplier', data) as unknown as Promise<ResponseModel<Id>>;
  },

  /** 编辑供应商档案 */
  update: (data: PartnerSupplierUpdateDTO): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 列表行内批量保存发生变更且启用未审的供应商行 */
  updateRows: (data: Pick<PartnerSupplierActionDTO, 'rows'>): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier/rows', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 批量启停供应商档案 */
  changeStatus: (data: Pick<PartnerSupplierActionDTO, 'targets' | 'status'>): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier/status', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 批量快捷修改供应商备用字段 1 */
  changeExtension: (data: Pick<PartnerSupplierActionDTO, 'targets' | 'extendStr1'>): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier/extension', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 本页相邻两行供应商上移/下移调序 */
  changeOrder: (
    data: Pick<
      PartnerSupplierActionDTO,
      'id' | 'version' | 'extensionVersion' | 'adjacentId' | 'adjacentVersion' | 'adjacentExtensionVersion' | 'direction' | 'query'
    >
  ): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier/order', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 批量办理普通审核或撤审 */
  changeApproval: (data: Pick<PartnerSupplierActionDTO, 'targets' | 'approved'>): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier/approval', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 批量办理财务审核或撤销财务审核 */
  changeFinanceApproval: (data: Pick<PartnerSupplierActionDTO, 'targets' | 'approved'>): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier/finance-approval', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 批量办理附件列表独立审核或撤销附件审核 */
  changeAttachmentApproval: (data: Pick<PartnerSupplierActionDTO, 'targets' | 'approved'>): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier/attachment-approval', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 查询指定供应商全部有效付款方式明细 */
  queryPayTypes: (id: IdInput): Promise<ResponseModel<PartnerSupplierPayTypeVO[]>> => {
    return getRequest(`/admin/partner/supplier/${toId(id)}/pay-types`) as unknown as Promise<ResponseModel<PartnerSupplierPayTypeVO[]>>;
  },

  /** 批量新增供应商付款方式明细 */
  createPayTypes: (data: PartnerSupplierPayTypeSaveDTO): Promise<ResponseModel<void>> => {
    return postRequest('/admin/partner/supplier/pay-types', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 批量保存（更新或混合新增）供应商付款方式明细 */
  updatePayTypes: (data: PartnerSupplierPayTypeSaveDTO): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier/pay-types', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 批量逻辑删除供应商付款方式明细 */
  deletePayTypes: (data: PartnerSupplierPayTypeDeleteDTO): Promise<ResponseModel<void>> => {
    return deleteRequest('/admin/partner/supplier/pay-types', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 查询指定供应商附件列表（仅 file_type = 2） */
  queryAttachments: (id: IdInput): Promise<ResponseModel<PartnerSupplierAttachmentVO[]>> => {
    return getRequest(`/admin/partner/supplier/${toId(id)}/attachments`) as unknown as Promise<ResponseModel<PartnerSupplierAttachmentVO[]>>;
  },

  /** 批量新增供应商附件列表行 */
  createAttachments: (data: PartnerSupplierAttachmentSaveDTO): Promise<ResponseModel<void>> => {
    return postRequest('/admin/partner/supplier/attachments', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 批量保存（更新或混合新增）供应商附件列表行 */
  updateAttachments: (data: PartnerSupplierAttachmentSaveDTO): Promise<ResponseModel<void>> => {
    return putRequest('/admin/partner/supplier/attachments', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 批量逻辑删除供应商附件列表行 */
  deleteAttachments: (data: PartnerSupplierAttachmentDeleteDTO): Promise<ResponseModel<void>> => {
    return deleteRequest('/admin/partner/supplier/attachments', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 分页查询指定供应商受控操作摘要日志 */
  queryLogs: (id: IdInput, params: PartnerLogQueryModel): Promise<ResponseModel<PageResultModel<PartnerLogVO>>> => {
    return getRequest(`/admin/partner/supplier/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<PartnerLogVO>>>;
  },

  /** 下载供应商普通 25 列导入模板 */
  downloadTemplate: () => {
    return getDownload('/admin/partner/supplier/import-template');
  },

  /** 上传文件执行供应商普通 25 列导入 */
  importExcel: (file: File): Promise<ResponseModel<ExcelImportResultVO<PartnerSupplierImportRow>>> => {
    const formData = new FormData();
    formData.append('file', file);
    return postRequest('/admin/partner/supplier/imports/excel', formData) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<PartnerSupplierImportRow>>
    >;
  },

  /** 重传修正行执行供应商普通 25 列导入 */
  importRows: (rows: ExcelImportRowDTO<PartnerSupplierImportRow>[]): Promise<ResponseModel<ExcelImportResultVO<PartnerSupplierImportRow>>> => {
    return postRequest('/admin/partner/supplier/imports', { rows }) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<PartnerSupplierImportRow>>
    >;
  },

  /** 导出当前页可见行列供应商 Excel */
  exportExcel: (data: PartnerSupplierExportDTO) => {
    return postDownload('/admin/partner/supplier/exports', data);
  },

  /** 下载供应商多语言 6 列导入模板 */
  downloadTranslationTemplate: () => {
    return getDownload('/admin/partner/supplier/translations/import-template');
  },

  /** 上传文件执行供应商多语言 6 列导入 */
  importTranslationsExcel: (file: File): Promise<ResponseModel<ExcelImportResultVO<PartnerTranslationImportRow>>> => {
    const formData = new FormData();
    formData.append('file', file);
    return postRequest('/admin/partner/supplier/translations/imports/excel', formData) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<PartnerTranslationImportRow>>
    >;
  },

  /** 重传修正行执行供应商多语言 6 列导入 */
  importTranslationRows: (
    rows: ExcelImportRowDTO<PartnerTranslationImportRow>[]
  ): Promise<ResponseModel<ExcelImportResultVO<PartnerTranslationImportRow>>> => {
    return postRequest('/admin/partner/supplier/translations/imports', { rows }) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<PartnerTranslationImportRow>>
    >;
  },

  /** 按当前筛选条件跨页导出供应商多语言固定 6 列 */
  exportTranslations: (params: PartnerSupplierQueryModel) => {
    return getDownload('/admin/partner/supplier/translations/exports', params);
  },
};

/** 公共 ExcelImport 组件适配：供应商普通 25 列导入接口 */
export const supplierImportApi: ExcelImportApi<PartnerSupplierImportRow> = {
  downloadTemplate: () => supplierApi.downloadTemplate(),
  importExcel: async (file: File) => (await supplierApi.importExcel(file)).data,
  importRows: async (rows: ExcelImportRowDTO<PartnerSupplierImportRow>[]) => (await supplierApi.importRows(rows)).data,
};

/** 公共 ExcelImport 组件适配：供应商多语言 6 列导入接口 */
export const supplierTranslationImportApi: ExcelImportApi<PartnerTranslationImportRow> = {
  downloadTemplate: () => supplierApi.downloadTranslationTemplate(),
  importExcel: async (file: File) => (await supplierApi.importTranslationsExcel(file)).data,
  importRows: async (rows: ExcelImportRowDTO<PartnerTranslationImportRow>[]) => (await supplierApi.importTranslationRows(rows)).data,
};
