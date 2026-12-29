import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicDeliveryAddressVO, BasicDeliveryAddressInput, BasicDeliveryAddressQueryDTO } from './delivery-address-model';

/** 送货地址档案 */
export const basicDeliveryAddressApi = {
  updateDefault: (data: Pick<BasicDeliveryAddressVO, 'id' | 'version'>) => putRequest('/admin/basic/delivery-address/default', data),
  exportRows: (query: object) => getDownload('/admin/basic/delivery-address/exports', query),
  queryPage: (params: PageParamModel & BasicDeliveryAddressQueryDTO) =>
    getRequest('/admin/basic/delivery-address/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicDeliveryAddressVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/delivery-address/${id}`) as unknown as Promise<ResponseModel<BasicDeliveryAddressVO>>,
  queryOptions: () => getRequest('/admin/basic/delivery-address/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicDeliveryAddressInput, config?: SessionRequestConfig) => postRequest('/admin/basic/delivery-address', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicDeliveryAddressInput & Pick<BasicDeliveryAddressVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/delivery-address', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicDeliveryAddressVO, 'id' | 'version'>) =>
    deleteRequest('/admin/basic/delivery-address', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/basic/delivery-address/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
