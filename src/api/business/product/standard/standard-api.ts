import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ProductStandardVO, ProductStandardInput, ProductStandardQueryDTO } from './standard-model';

/** 执行标准档案 */
export const productStandardApi = {
  exportRows: (query: object) => getDownload('/admin/product/standard/exports', query),
  queryPage: (params: PageParamModel & ProductStandardQueryDTO) =>
    getRequest('/admin/product/standard/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProductStandardVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/product/standard/${id}`) as unknown as Promise<ResponseModel<ProductStandardVO>>,
  queryReference: (id: Id) => getRequest(`/admin/product/standard/${id}/reference`) as unknown as Promise<ResponseModel<ProductStandardVO>>,
  queryOptions: () => getRequest('/admin/product/standard/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: ProductStandardInput, config?: SessionRequestConfig) => postRequest('/admin/product/standard', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: ProductStandardInput & Pick<ProductStandardVO, 'id' | 'version'>) =>
    putRequest('/admin/product/standard', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<ProductStandardVO, 'id' | 'version'>) =>
    deleteRequest('/admin/product/standard', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/product/standard/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
