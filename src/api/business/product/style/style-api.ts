import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ProductStyleVO, ProductStyleInput, ProductStyleQueryDTO } from './style-model';

/** 款式风格 */
export const productStyleApi = {
  queryPage: (params: PageParamModel & ProductStyleQueryDTO) =>
    getRequest('/admin/product/style/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProductStyleVO>>>,
  queryList: (params?: ProductStyleQueryDTO) =>
    getRequest('/admin/product/style/list', params) as unknown as Promise<ResponseModel<ProductStyleVO[]>>,
  queryDetail: (id: Id) => getRequest(`/admin/product/style/${id}`) as unknown as Promise<ResponseModel<ProductStyleVO>>,
  queryOptions: () => getRequest('/admin/product/style/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: ProductStyleInput) => postRequest('/admin/product/style', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: ProductStyleInput & Pick<ProductStyleVO, 'id' | 'version'>) =>
    putRequest('/admin/product/style', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<ProductStyleVO, 'id' | 'version'>) => deleteRequest('/admin/product/style', data) as unknown as Promise<ResponseModel<void>>,
};
