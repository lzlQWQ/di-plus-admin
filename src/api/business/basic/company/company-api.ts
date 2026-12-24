import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicCompanyVO, BasicCompanyInput, BasicCompanyQueryDTO } from './company-model';

/** 公司档案 */
export const basicCompanyApi = {
  exportRows: (query: object) => getDownload('/admin/basic/company/exports', query),
  queryPage: (params: PageParamModel & BasicCompanyQueryDTO) =>
    getRequest('/admin/basic/company/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicCompanyVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/company/${id}`) as unknown as Promise<ResponseModel<BasicCompanyVO>>,
  queryOptions: () => getRequest('/admin/basic/company/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicCompanyInput) => postRequest('/admin/basic/company', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicCompanyInput & Pick<BasicCompanyVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/company', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicCompanyVO, 'id' | 'version'>) => deleteRequest('/admin/basic/company', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/basic/company/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
