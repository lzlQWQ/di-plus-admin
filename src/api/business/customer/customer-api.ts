/*
 * 客户档案管理端 REST 接口（严格对应后端 /admin/customer 全部 20 个端点）
 *
 * @author lzl
 * @since 2026-12-23
 */
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SelectOption } from '/@/types/select-option';
import type { ExcelImportApi, ExcelImportResultVO, ExcelImportRowDTO } from '/@/components/support/excel-import/types';
import type {
  CustomerActionDTO,
  CustomerArchiveAddDTO,
  CustomerArchiveQueryDTO,
  CustomerArchiveUpdateDTO,
  CustomerArchiveVO,
  CustomerConfigurationVO,
  CustomerImportDTO,
  CustomerLogQueryDTO,
  CustomerLogVO,
  CustomerOptionQueryDTO,
  CustomerOrderDTO,
  CustomerTranslationImportDTO,
} from './customer-model';

/** 客户档案管理端 REST 接口集合 */
export const customerApi = {
  /** 1. 读取客户档案配置（含多语言开关与导入模板元信息） */
  queryConfiguration: (): Promise<ResponseModel<CustomerConfigurationVO>> =>
    getRequest('/admin/customer/configuration') as unknown as Promise<ResponseModel<CustomerConfigurationVO>>,

  /** 2. 分页查询客户档案列表 */
  queryPage: (params: CustomerArchiveQueryDTO): Promise<ResponseModel<PageResultModel<CustomerArchiveVO>>> =>
    getRequest('/admin/customer/page', params) as unknown as Promise<ResponseModel<PageResultModel<CustomerArchiveVO>>>,

  /** 3. 查询单个客户档案详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<CustomerArchiveVO>> =>
    getRequest(`/admin/customer/${toId(id)}`) as unknown as Promise<ResponseModel<CustomerArchiveVO>>,

  /** 4. 查询客户档案平铺下拉选项（支持母公司筛选、含停用与排除指定客户） */
  queryOptions: (params?: CustomerOptionQueryDTO): Promise<ResponseModel<SelectOption[]>> =>
    getRequest('/admin/customer/options', params) as unknown as Promise<ResponseModel<SelectOption[]>>,

  /** 5. 受控查询业务员所属部门（禁止前端拆解人员下拉 label） */
  querySalesmanDepartment: (userId: IdInput): Promise<ResponseModel<SelectOption | null>> =>
    getRequest(`/admin/customer/salesman/${toId(userId)}/department`) as unknown as Promise<ResponseModel<SelectOption | null>>,

  /** 6. 新建客户档案（空路径无尾斜杠），返回新建主键 ID */
  create: (data: CustomerArchiveAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/customer', data) as unknown as Promise<ResponseModel<Id>>,

  /** 7. 编辑客户档案（空路径无尾斜杠） */
  update: (data: CustomerArchiveUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/customer', data) as unknown as Promise<ResponseModel<void>>,

  /** 8. 批量启用或停用客户档案 */
  changeStatus: (data: Pick<CustomerActionDTO, 'targets' | 'status'>): Promise<ResponseModel<void>> =>
    putRequest('/admin/customer/status', data) as unknown as Promise<ResponseModel<void>>,

  /** 9. 批量业务审核或撤销业务审核 */
  changeApproval: (data: Pick<CustomerActionDTO, 'targets' | 'approved'>): Promise<ResponseModel<void>> =>
    putRequest('/admin/customer/approval', data) as unknown as Promise<ResponseModel<void>>,

  /** 10. 批量财务审核或撤销财务审核 */
  changeFinanceApproval: (data: Pick<CustomerActionDTO, 'targets' | 'approved'>): Promise<ResponseModel<void>> =>
    putRequest('/admin/customer/finance-approval', data) as unknown as Promise<ResponseModel<void>>,

  /** 11. 列表默认排序下本页相邻两行上移/下移 */
  changeOrder: (data: CustomerOrderDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/customer/order', data) as unknown as Promise<ResponseModel<void>>,

  /** 12. 按当前筛选条件跨页全量导出客户档案 Excel */
  exportExcel: (params: CustomerArchiveQueryDTO): Promise<void> =>
    getDownload('/admin/customer/exports', params) as Promise<void>,

  /** 13. 下载客户档案 24 列普通导入模板 */
  downloadImportTemplate: (): Promise<void> =>
    getDownload('/admin/customer/import-template') as Promise<void>,

  /** 14. 上传 24 列普通导入 Excel 并整批校验落库 */
  importExcel: (file: File): Promise<ResponseModel<ExcelImportResultVO<CustomerImportDTO>>> => {
    const formData = new FormData();
    formData.append('file', file);
    return postRequest('/admin/customer/imports/excel', formData) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<CustomerImportDTO>>
    >;
  },

  /** 15. 提交修正后的全部 24 列普通导入行并重新整批校验落库 */
  importRows: (rows: ExcelImportRowDTO<CustomerImportDTO>[]): Promise<ResponseModel<ExcelImportResultVO<CustomerImportDTO>>> =>
    postRequest('/admin/customer/imports', { rows }) as unknown as Promise<ResponseModel<ExcelImportResultVO<CustomerImportDTO>>>,

  /** 16. 按当前筛选条件跨页导出客户多语言固定 6 列 */
  exportTranslations: (params: CustomerArchiveQueryDTO): Promise<void> =>
    getDownload('/admin/customer/translations/exports', params) as Promise<void>,

  /** 17. 下载客户多语言 6 列导入模板 */
  downloadTranslationTemplate: (): Promise<void> =>
    getDownload('/admin/customer/translations/import-template') as Promise<void>,

  /** 18. 上传客户多语言 6 列 Excel 并整批校验落库 */
  importTranslationsExcel: (file: File): Promise<ResponseModel<ExcelImportResultVO<CustomerTranslationImportDTO>>> => {
    const formData = new FormData();
    formData.append('file', file);
    return postRequest('/admin/customer/translations/imports/excel', formData) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<CustomerTranslationImportDTO>>
    >;
  },

  /** 19. 提交修正后的全部多语言 6 列导入行并重新整批校验落库 */
  importTranslationRows: (
    rows: ExcelImportRowDTO<CustomerTranslationImportDTO>[]
  ): Promise<ResponseModel<ExcelImportResultVO<CustomerTranslationImportDTO>>> =>
    postRequest('/admin/customer/translations/imports', { rows }) as unknown as Promise<
      ResponseModel<ExcelImportResultVO<CustomerTranslationImportDTO>>
    >,

  /** 20. 分页查询指定客户档案的受控变更记录 */
  queryLogs: (id: IdInput, params: CustomerLogQueryDTO): Promise<ResponseModel<PageResultModel<CustomerLogVO>>> =>
    getRequest(`/admin/customer/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<CustomerLogVO>>>,
};

/** 公共 ExcelImport 适配：客户档案 24 列普通导入 */
export const customerImportApi: ExcelImportApi<CustomerImportDTO> = {
  downloadTemplate: () => customerApi.downloadImportTemplate(),
  importExcel: async (file: File) => (await customerApi.importExcel(file)).data,
  importRows: async (rows: ExcelImportRowDTO<CustomerImportDTO>[]) => (await customerApi.importRows(rows)).data,
};

/** 公共 ExcelImport 适配：客户档案 6 列多语言导入 */
export const customerTranslationImportApi: ExcelImportApi<CustomerTranslationImportDTO> = {
  downloadTemplate: () => customerApi.downloadTranslationTemplate(),
  importExcel: async (file: File) => (await customerApi.importTranslationsExcel(file)).data,
  importRows: async (rows: ExcelImportRowDTO<CustomerTranslationImportDTO>[]) => (await customerApi.importTranslationRows(rows)).data,
};
