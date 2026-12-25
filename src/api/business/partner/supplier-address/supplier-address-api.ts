import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PartnerSupplierAddressVO, PartnerSupplierAddressInput, PartnerSupplierAddressQueryDTO } from './supplier-address-model';

/** 供应商地址档案 */
export const partnerSupplierAddressApi = {
  exportRows: (query: object) => getDownload('/admin/partner/supplier-address/exports', query),
  queryPage: (params: PageParamModel & PartnerSupplierAddressQueryDTO) =>
    getRequest('/admin/partner/supplier-address/page', params) as unknown as Promise<ResponseModel<PageResultModel<PartnerSupplierAddressVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/partner/supplier-address/${id}`) as unknown as Promise<ResponseModel<PartnerSupplierAddressVO>>,
  suppliers: () => getRequest('/admin/partner/supplier-address/suppliers') as unknown as Promise<ResponseModel<SelectOption[]>>,
  queryOptions: () => getRequest('/admin/partner/supplier-address/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: PartnerSupplierAddressInput, config?: SessionRequestConfig) => postRequest('/admin/partner/supplier-address', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: PartnerSupplierAddressInput & Pick<PartnerSupplierAddressVO, 'id' | 'version'>) =>
    putRequest('/admin/partner/supplier-address', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<PartnerSupplierAddressVO, 'id' | 'version'>) =>
    deleteRequest('/admin/partner/supplier-address', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/partner/supplier-address/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
