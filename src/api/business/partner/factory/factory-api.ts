/*
 * 加工厂档案与生产线管理端接口（固定路由基址 /admin/partner/factory）
 *
 * @author lzl
 * @since 2026-12-23
 */
import { deleteRequest, getDownload, getRequest, postDownload, postRequest, putRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ExcelImportResultVO, ExcelImportRowDTO } from '/@/components/support/excel-import/types';
import type {
  PartnerConfigurationVO,
  PartnerFactoryActionDTO,
  PartnerFactoryAddDTO,
  PartnerFactoryExportDTO,
  PartnerFactoryImportDTO,
  PartnerFactoryLineAddDTO,
  PartnerFactoryLineUpdateDTO,
  PartnerFactoryLineVO,
  PartnerFactoryQueryDTO,
  PartnerFactoryUpdateDTO,
  PartnerFactoryVO,
  PartnerLogQueryModel,
  PartnerLogVO,
} from './factory-model';

/** 加工厂档案管理端 REST 接口集合 */
export const factoryApi = {
  /** 读取加工厂档案入口生效配置与 20 列导入模板契约 */
  queryConfiguration: (): Promise<ResponseModel<PartnerConfigurationVO>> =>
    getRequest('/admin/partner/factory/configuration') as unknown as Promise<ResponseModel<PartnerConfigurationVO>>,

  /** 分页查询加工厂档案列表 */
  queryPage: (params: PartnerFactoryQueryDTO): Promise<ResponseModel<PageResultModel<PartnerFactoryVO>>> =>
    getRequest('/admin/partner/factory/page', params) as unknown as Promise<ResponseModel<PageResultModel<PartnerFactoryVO>>>,

  /** 查询单个加工厂档案详情 */
  queryDetail: (id: IdInput): Promise<ResponseModel<PartnerFactoryVO>> =>
    getRequest(`/admin/partner/factory/${toId(id)}`) as unknown as Promise<ResponseModel<PartnerFactoryVO>>,

  /** 新增加工厂档案，返回新建主键 ID */
  create: (data: PartnerFactoryAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/partner/factory', data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑加工厂档案 */
  update: (data: PartnerFactoryUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/partner/factory', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量启停加工厂档案（按目标 status 严格复核权限，禁止同态重复启停） */
  changeStatus: (data: PartnerFactoryActionDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/partner/factory/status', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量快捷修改加工厂备用字段 1 */
  changeExtension: (data: PartnerFactoryActionDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/partner/factory/extension', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量移动加工厂加工类型（全量替换为单一目标类型，不动分类） */
  moveTypes: (data: PartnerFactoryActionDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/partner/factory/types', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量将所选加工厂生成或复用绑定为客户档案 */
  genCustomer: (data: PartnerFactoryActionDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/partner/factory/gen-customer', data) as unknown as Promise<ResponseModel<void>>,

  /** 查询指定加工厂下的有效生产线明细列表 */
  queryLines: (id: IdInput): Promise<ResponseModel<PartnerFactoryLineVO[]>> =>
    getRequest(`/admin/partner/factory/${toId(id)}/lines`) as unknown as Promise<ResponseModel<PartnerFactoryLineVO[]>>,

  /** 批量新增加工厂生产线明细 */
  createLines: (data: PartnerFactoryLineAddDTO): Promise<ResponseModel<void>> =>
    postRequest('/admin/partner/factory/lines', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量编辑（含混合新增）加工厂生产线明细 */
  updateLines: (data: PartnerFactoryLineUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/partner/factory/lines', data) as unknown as Promise<ResponseModel<void>>,

  /** 批量删除加工厂生产线明细 */
  deleteLines: (data: PartnerFactoryLineUpdateDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/partner/factory/lines', data) as unknown as Promise<ResponseModel<void>>,

  /** 分页查询指定加工厂档案的操作日志 */
  queryLogs: (id: IdInput, params: PartnerLogQueryModel): Promise<ResponseModel<PageResultModel<PartnerLogVO>>> =>
    getRequest(`/admin/partner/factory/${toId(id)}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<PartnerLogVO>>>,

  /** 下载加工厂 20 列 Excel 导入模板 */
  downloadImportTemplate: (): Promise<void> => getDownload('/admin/partner/factory/import-template') as Promise<void>,

  /** 上传加工厂 20 列 Excel 文件并执行整批校验与落库 */
  importExcel: async (file: File): Promise<ExcelImportResultVO<PartnerFactoryImportDTO>> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = (await postRequest('/admin/partner/factory/imports/excel', formData)) as unknown as ResponseModel<
      ExcelImportResultVO<PartnerFactoryImportDTO>
    >;
    return res.data;
  },

  /** 提交页面修订后的全部导入行并重新整批校验与落库 */
  importRows: async (rows: ExcelImportRowDTO<PartnerFactoryImportDTO>[]): Promise<ExcelImportResultVO<PartnerFactoryImportDTO>> => {
    const res = (await postRequest('/admin/partner/factory/imports', { rows })) as unknown as ResponseModel<
      ExcelImportResultVO<PartnerFactoryImportDTO>
    >;
    return res.data;
  },

  /** 当前页受控导出加工厂 Excel */
  exportCurrentPage: (data: PartnerFactoryExportDTO): Promise<void> =>
    postDownload('/admin/partner/factory/exports', data) as Promise<void>,
};
