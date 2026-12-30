import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PersonnelQuery, PersonnelRow, Payload } from '/@/api/business/personnel/personnel-model';
import type { CapacityPeriod, CapacitySource, CapacityApply } from '/@/api/business/personnel/personnel-model';

/** 班组日人力 */
export const capacityApi = {
  previewStandards: (params: CapacityPeriod) =>
    getRequest('/admin/business/personnel/capacities/standards', params) as unknown as Promise<ResponseModel<CapacitySource[]>>,
  applyStandards: (body: CapacityApply) =>
    putRequest('/admin/business/personnel/capacities/standards', body) as unknown as Promise<ResponseModel<number>>,
  queryPage: (params: PersonnelQuery) =>
    getRequest('/admin/business/personnel/capacities/page', params) as unknown as Promise<ResponseModel<PageResultModel<PersonnelRow>>>,
  queryDetail: (id: Id) => getRequest('/admin/business/personnel/capacities/' + id) as unknown as Promise<ResponseModel<PersonnelRow>>,
  create: (body: Payload) => postRequest('/admin/business/personnel/capacities', body) as unknown as Promise<ResponseModel<Id>>,
  update: (body: Payload) => putRequest('/admin/business/personnel/capacities', body) as unknown as Promise<ResponseModel<void>>,
};
