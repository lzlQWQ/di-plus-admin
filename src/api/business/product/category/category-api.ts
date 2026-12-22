import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ProductCategoryVO, ProductCategoryInput, ProductCategoryQueryDTO } from './category-model';

/** 款号分类 */
export const productCategoryApi = {
  queryPage: (params: PageParamModel & ProductCategoryQueryDTO) =>
    getRequest('/admin/product/category/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProductCategoryVO>>>,
  queryList: (params?: ProductCategoryQueryDTO) =>
    getRequest('/admin/product/category/list', params) as unknown as Promise<ResponseModel<ProductCategoryVO[]>>,
  queryDetail: (id: Id) => getRequest(`/admin/product/category/${id}`) as unknown as Promise<ResponseModel<ProductCategoryVO>>,
  queryOptions: () => getRequest('/admin/product/category/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: ProductCategoryInput) => postRequest('/admin/product/category', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: ProductCategoryInput & Pick<ProductCategoryVO, 'id' | 'version'>) =>
    putRequest('/admin/product/category', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<ProductCategoryVO, 'id' | 'version'>) =>
    deleteRequest('/admin/product/category', data) as unknown as Promise<ResponseModel<void>>,
  updatePosition: (data: { id: Id; version: number; direction: 'up' | 'down' }) =>
    putRequest('/admin/product/category/position', data) as unknown as Promise<ResponseModel<void>>,
};
