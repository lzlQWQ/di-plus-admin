import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PersonnelQuery, PersonnelRow, Payload } from '/@/api/business/personnel/personnel-model';
import type { SelectOption } from '/@/types/select-option';

/** 生产班组 */
export const teamApi = {
  queryPage: (params: PersonnelQuery) =>
    getRequest('/admin/business/personnel/teams/page', params) as unknown as Promise<ResponseModel<PageResultModel<PersonnelRow>>>,
  queryDetail: (id: Id) => getRequest('/admin/business/personnel/teams/' + id) as unknown as Promise<ResponseModel<PersonnelRow>>,
  create: (body: Payload) => postRequest('/admin/business/personnel/teams', body) as unknown as Promise<ResponseModel<Id>>,
  update: (body: Payload) => putRequest('/admin/business/personnel/teams', body) as unknown as Promise<ResponseModel<void>>,
  options: (keyword?: string) =>
    getRequest('/admin/business/personnel/teams/options', { keyword }) as unknown as Promise<ResponseModel<SelectOption[]>>,
};
