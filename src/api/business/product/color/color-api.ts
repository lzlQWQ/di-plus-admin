import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type {
  ProductColorCategoryVO,
  ProductColorCategoryInput,
  ProductColorCategoryQueryDTO,
  ProductColorVO,
  ProductColorInput,
  ProductColorQueryDTO,
} from './color-model';

/** 颜色分类 */
export const productColorCategoryApi = {
  queryPage: (params: PageParamModel & ProductColorCategoryQueryDTO) =>
    getRequest('/admin/product/color-category/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProductColorCategoryVO>>>,
  queryList: (params?: ProductColorCategoryQueryDTO) =>
    getRequest('/admin/product/color-category/list', params) as unknown as Promise<ResponseModel<ProductColorCategoryVO[]>>,
  queryDetail: (id: Id) => getRequest(`/admin/product/color-category/${id}`) as unknown as Promise<ResponseModel<ProductColorCategoryVO>>,
  create: (data: ProductColorCategoryInput) => postRequest('/admin/product/color-category', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: ProductColorCategoryInput & Pick<ProductColorCategoryVO, 'id' | 'version'>) =>
    putRequest('/admin/product/color-category', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<ProductColorCategoryVO, 'id' | 'version'>) =>
    deleteRequest('/admin/product/color-category', data) as unknown as Promise<ResponseModel<void>>,
  updatePosition: (data: { id: Id; version: number; direction: 'up' | 'down' }) =>
    putRequest('/admin/product/color-category/position', data) as unknown as Promise<ResponseModel<void>>,
};

/** 颜色档案 */
export const productColorApi = {
  queryPage: (params: PageParamModel & ProductColorQueryDTO) =>
    getRequest('/admin/product/color/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProductColorVO>>>,
  queryList: (params?: ProductColorQueryDTO) =>
    getRequest('/admin/product/color/list', params) as unknown as Promise<ResponseModel<ProductColorVO[]>>,
  queryDetail: (id: Id) => getRequest(`/admin/product/color/${id}`) as unknown as Promise<ResponseModel<ProductColorVO>>,
  queryOptions: () => getRequest('/admin/product/color/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: ProductColorInput) => postRequest('/admin/product/color', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: ProductColorInput & Pick<ProductColorVO, 'id' | 'version'>) =>
    putRequest('/admin/product/color', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<ProductColorVO, 'id' | 'version'>) => deleteRequest('/admin/product/color', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/product/color/disabled', data) as unknown as Promise<ResponseModel<void>>,
  updateApproval: (data: { id: Id; version: number; approvedFlag: boolean }) =>
    putRequest('/admin/product/color/approval', data) as unknown as Promise<ResponseModel<void>>,
};
