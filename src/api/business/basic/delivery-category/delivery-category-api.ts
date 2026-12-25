import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicDeliveryCategoryVO, BasicDeliveryCategoryInput, BasicDeliveryCategoryQueryDTO } from './delivery-category-model';

/** 送货公司分类 */
export const basicDeliveryCategoryApi = {
  exportRows: (query: object) => getDownload('/admin/basic/delivery-category/exports', query),
  queryPage: (params: PageParamModel & BasicDeliveryCategoryQueryDTO) =>
    getRequest('/admin/basic/delivery-category/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicDeliveryCategoryVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/delivery-category/${id}`) as unknown as Promise<ResponseModel<BasicDeliveryCategoryVO>>,
  queryList: (params?: BasicDeliveryCategoryQueryDTO) => getRequest('/admin/basic/delivery-category/list', params) as unknown as Promise<ResponseModel<BasicDeliveryCategoryVO[]>>,
  queryOptions: () => getRequest('/admin/basic/delivery-category/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicDeliveryCategoryInput, config?: SessionRequestConfig) => postRequest('/admin/basic/delivery-category', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicDeliveryCategoryInput & Pick<BasicDeliveryCategoryVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/delivery-category', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicDeliveryCategoryVO, 'id' | 'version'>) =>
    deleteRequest('/admin/basic/delivery-category', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/basic/delivery-category/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
