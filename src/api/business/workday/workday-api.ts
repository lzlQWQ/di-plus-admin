import { getDownload, getRequest, postRequest, putRequest, type SessionRequestConfig } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Estimate, Workday, WorkdayChange, WorkdayQuery } from './workday-model';

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const workdayApi = {
  month: (params: WorkdayQuery) => response<Workday[]>(getRequest('/admin/workday', params)),
  generate: (data: { yearMonth: string; weekdays: number[]; extensions?: WorkdayChange['extensions'] }) =>
    response<number>(postRequest('/admin/workday/generations', data)),
  update: (days: WorkdayChange[], config?: SessionRequestConfig) => response<number>(putRequest('/admin/workday', { days }, config)),
  estimate: (startDate: string, days: number) => response<Estimate>(getRequest('/admin/workday/estimates', { startDate, days })),
  exportExcel: (params: WorkdayQuery & { days: string }) => getDownload('/admin/workday/exports', params),
};
