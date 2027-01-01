import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Hours, HoursInput, HoursKey, HoursQuery, HoursValues } from './hours-model';
import type { HoursAction } from '/@/constants/business/workpay/hours/hours-const';

type Result<T = void> = Promise<ResponseModel<T>>;
export const workHoursApi = {
  queryPage: (query: HoursQuery) => getRequest('/admin/workpay/hours/page', query) as unknown as Result<PageResultModel<Hours>>,
  queryDetail: (id: Id) => getRequest(`/admin/workpay/hours/${id}`) as unknown as Result<Hours>,
  add: (input: HoursInput, config?: Parameters<typeof postRequest>[2]) =>
    postRequest('/admin/workpay/hours', input, config) as unknown as Result<Id>,
  update: (input: HoursValues & HoursKey, config?: Parameters<typeof putRequest>[2]) =>
    putRequest('/admin/workpay/hours', input, config) as unknown as Result,
  transition: (action: HoursAction, input: HoursKey) => putRequest('/admin/workpay/hours/' + action, input) as unknown as Result,
  payable: (query: HoursQuery & { employeeId: Id; month: string }) =>
    getRequest('/admin/workpay/hours/payable', query) as unknown as Result<PageResultModel<Hours>>,
  exportExcel: (query: HoursQuery) => getDownload('/admin/workpay/hours/exports', query),
};
