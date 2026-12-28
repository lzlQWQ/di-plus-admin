import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { CapacityChange, CapacityDay, CapacityRange, DayPlan, ScheduleKey, ScheduleQuery, ScheduleSplit } from './schedule-model';

const base = '/admin/production/schedule';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const scheduleApi = {
  capacities: (query: CapacityRange) => response<CapacityDay[]>(getRequest(`${base}/capacities`, query)),
  saveCapacity: (body: Pick<CapacityRange, 'factoryId' | 'lineId'> & { days: CapacityChange[] }) =>
    response<number>(putRequest(`${base}/capacities`, body)),
  preview: (body: ScheduleSplit) => response<DayPlan[]>(postRequest(`${base}/preview`, body)),
  split: (body: ScheduleSplit & { days: DayPlan[] }, config?: Parameters<typeof postRequest>[2]) =>
    response<Id[]>(postRequest(`${base}/splits`, body, config)),
  shift: (body: ScheduleKey & { bizDate: string }) => response<string>(putRequest(`${base}/shifts`, body)),
  lock: (body: ScheduleKey) => response<Id>(putRequest(`${base}/locks`, body)),
  unlock: (body: ScheduleKey) => response<Id>(putRequest(`${base}/unlocks`, body)),
  exportExcel: (params: ScheduleQuery) => getDownload(`${base}/exports`, params),
};
