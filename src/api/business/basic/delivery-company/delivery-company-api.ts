import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicDeliveryCompanyVO, BasicDeliveryCompanyInput, BasicDeliveryCompanyQueryDTO } from './delivery-company-model';

/** 送货公司档案 */
export const basicDeliveryCompanyApi = {
  exportRows: (query: object) => getDownload('/admin/basic/delivery-company/exports', query),
  queryPage: (params: PageParamModel & BasicDeliveryCompanyQueryDTO) =>
    getRequest('/admin/basic/delivery-company/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicDeliveryCompanyVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/delivery-company/${id}`) as unknown as Promise<ResponseModel<BasicDeliveryCompanyVO>>,
  queryOptions: () => getRequest('/admin/basic/delivery-company/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicDeliveryCompanyInput, config?: SessionRequestConfig) => postRequest('/admin/basic/delivery-company', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicDeliveryCompanyInput & Pick<BasicDeliveryCompanyVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/delivery-company', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicDeliveryCompanyVO, 'id' | 'version'>) =>
    deleteRequest('/admin/basic/delivery-company', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/basic/delivery-company/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
