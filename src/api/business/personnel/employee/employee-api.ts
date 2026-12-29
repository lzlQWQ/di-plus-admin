import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PersonnelQuery, PersonnelRow, Payload } from '/@/api/business/personnel/personnel-model';
import type { SelectOption } from '/@/types/select-option';

/** 业务员工 */
export const employeeApi = {
  queryPage: (params: PersonnelQuery) =>
    getRequest('/admin/business/personnel/employees/page', params) as unknown as Promise<ResponseModel<PageResultModel<PersonnelRow>>>,
  queryDetail: (id: Id) => getRequest('/admin/business/personnel/employees/' + id) as unknown as Promise<ResponseModel<PersonnelRow>>,
  create: (body: Payload) => postRequest('/admin/business/personnel/employees', body) as unknown as Promise<ResponseModel<Id>>,
  update: (body: Payload) => putRequest('/admin/business/personnel/employees', body) as unknown as Promise<ResponseModel<void>>,
  options: (keyword?: string) =>
    getRequest('/admin/business/personnel/employees/options', { keyword }) as unknown as Promise<ResponseModel<SelectOption[]>>,
};
