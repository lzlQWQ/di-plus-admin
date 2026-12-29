import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ProductBrandVO, ProductBrandInput, ProductBrandQueryDTO } from './brand-model';

/** 品牌档案 */
export const productBrandApi = {
  queryPage: (params: PageParamModel & ProductBrandQueryDTO) =>
    getRequest('/admin/product/brand/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProductBrandVO>>>,
  queryList: (params?: ProductBrandQueryDTO) =>
    getRequest('/admin/product/brand/list', params) as unknown as Promise<ResponseModel<ProductBrandVO[]>>,
  queryDetail: (id: Id) => getRequest(`/admin/product/brand/${id}`) as unknown as Promise<ResponseModel<ProductBrandVO>>,
  queryOptions: () => getRequest('/admin/product/brand/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: ProductBrandInput) => postRequest('/admin/product/brand', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: ProductBrandInput & Pick<ProductBrandVO, 'id' | 'version'>) =>
    putRequest('/admin/product/brand', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<ProductBrandVO, 'id' | 'version'>) => deleteRequest('/admin/product/brand', data) as unknown as Promise<ResponseModel<void>>,
  updatePosition: (data: { id: Id; version: number; direction: 'up' | 'down' }) =>
    putRequest('/admin/product/brand/position', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/product/brand/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
