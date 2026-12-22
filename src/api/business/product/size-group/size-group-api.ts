import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type {
  ProductSizeGroupVO,
  ProductSizeGroupInput,
  ProductSizeGroupQueryDTO,
  ProductSizeVO,
  ProductSizeInput,
  ProductSizeQueryDTO,
} from './size-group-model';

/** 尺码组 */
export const productSizeGroupApi = {
  queryPage: (params: PageParamModel & ProductSizeGroupQueryDTO) =>
    getRequest('/admin/product/size-group/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProductSizeGroupVO>>>,
  queryList: (params?: ProductSizeGroupQueryDTO) =>
    getRequest('/admin/product/size-group/list', params) as unknown as Promise<ResponseModel<ProductSizeGroupVO[]>>,
  queryDetail: (id: Id) => getRequest(`/admin/product/size-group/${id}`) as unknown as Promise<ResponseModel<ProductSizeGroupVO>>,
  queryOptions: () => getRequest('/admin/product/size-group/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: ProductSizeGroupInput) => postRequest('/admin/product/size-group', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: ProductSizeGroupInput & Pick<ProductSizeGroupVO, 'id' | 'version'>) =>
    putRequest('/admin/product/size-group', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<ProductSizeGroupVO, 'id' | 'version'>) =>
    deleteRequest('/admin/product/size-group', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/product/size-group/disabled', data) as unknown as Promise<ResponseModel<void>>,
};

/** 尺码 */
export const productSizeApi = {
  queryPage: (params: PageParamModel & ProductSizeQueryDTO) =>
    getRequest('/admin/product/size/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProductSizeVO>>>,
  queryList: (params?: ProductSizeQueryDTO) => getRequest('/admin/product/size/list', params) as unknown as Promise<ResponseModel<ProductSizeVO[]>>,
  queryDetail: (id: Id) => getRequest(`/admin/product/size/${id}`) as unknown as Promise<ResponseModel<ProductSizeVO>>,
  create: (data: ProductSizeInput) => postRequest('/admin/product/size', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: ProductSizeInput & Pick<ProductSizeVO, 'id' | 'version'>) =>
    putRequest('/admin/product/size', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<ProductSizeVO, 'id' | 'version'>) => deleteRequest('/admin/product/size', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/product/size/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
