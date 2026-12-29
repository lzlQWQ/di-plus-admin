import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ProductApplicationVO, ProductApplicationInput, ApplicationIdentity } from './application-model';

type Result<T = void> = Promise<ResponseModel<T>>;
export const productApplicationApi = {
  queryPage: ({keyword, ...params}: PageParamModel & { keyword?: string }) =>
    getRequest('/admin/product/application/page', { ...params, name: keyword }) as unknown as Result<PageResultModel<ProductApplicationVO>>,
  queryDetail: (id: Id) => getRequest('/admin/product/application/' + id) as unknown as Result<ProductApplicationVO>,
  create: (data: ProductApplicationInput) => postRequest('/admin/product/application', data) as unknown as Result<Id>,
  update: (data: ProductApplicationInput & ApplicationIdentity) => putRequest('/admin/product/application', data) as unknown as Result,
  delete: (data: ApplicationIdentity) => deleteRequest('/admin/product/application', data) as unknown as Result,
  withdraw: (data: ApplicationIdentity) => putRequest('/admin/product/application/withdrawals', data) as unknown as Result,
  generate: (rows: ApplicationIdentity[], categoryId?: Id) =>
    postRequest('/admin/product/application/items', { rows, categoryId }) as unknown as Result<Id[]>,
};
