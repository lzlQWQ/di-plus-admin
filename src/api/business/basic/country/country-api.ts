import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicCountryVO, BasicCountryInput, BasicCountryQueryDTO } from './country-model';

/** 国家地区档案 */
export const basicCountryApi = {
  exportRows: (query: object) => getDownload('/admin/basic/country/exports', query),
  queryPage: (params: PageParamModel & BasicCountryQueryDTO) =>
    getRequest('/admin/basic/country/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicCountryVO>>>,
  queryList: (params?: BasicCountryQueryDTO) =>
    getRequest('/admin/basic/country/list', params) as unknown as Promise<ResponseModel<BasicCountryVO[]>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/country/${id}`) as unknown as Promise<ResponseModel<BasicCountryVO>>,
  queryOptions: () => getRequest('/admin/basic/country/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicCountryInput) => postRequest('/admin/basic/country', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicCountryInput & Pick<BasicCountryVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/country', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicCountryVO, 'id' | 'version'>) => deleteRequest('/admin/basic/country', data) as unknown as Promise<ResponseModel<void>>,
  updatePosition: (data: { id: Id; version: number; direction: 'up' | 'down' }) =>
    putRequest('/admin/basic/country/position', data) as unknown as Promise<ResponseModel<void>>,
};
