import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Action, Attendance, Calculation, FreezeCommand, Mode, Query, Summary } from './record-model';

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const attendanceApi = {
  page: (mode: Mode, params: Query) =>
    response<{ list: Attendance[]; total: number }>(
      mode === 'record' ? getRequest('/admin/attendance/record/page', params) : getRequest('/admin/attendance/rule/page', params)
    ),
  detail: (mode: Mode, id: Id) =>
    response<Attendance>(mode === 'record' ? getRequest(`/admin/attendance/record/${id}`) : getRequest(`/admin/attendance/rule/${id}`)),
  create: (mode: Mode, data: object) =>
    response<Id>(mode === 'record' ? postRequest('/admin/attendance/record', data) : postRequest('/admin/attendance/rule', data)),
  createBatch: (items: object[]) => response<number>(postRequest('/admin/attendance/record/batch', { items })),
  update: (mode: Mode, data: object) =>
    response<Id>(mode === 'record' ? putRequest('/admin/attendance/record', data) : putRequest('/admin/attendance/rule', data)),
  change: (action: Action, rows: Attendance[]) => {
    const body = { items: rows.map(({ id, version }) => ({ id, version })) };
    switch (action) {
      case 'approval':
        return response<number>(putRequest('/admin/attendance/record/approval', body));
      case 'reversal':
        return response<number>(putRequest('/admin/attendance/record/reversal', body));
      case 'rejection':
        return response<number>(putRequest('/admin/attendance/record/rejection', body));
      case 'restoration':
        return response<number>(putRequest('/admin/attendance/record/restoration', body));
      case 'cancellation':
        return response<number>(putRequest('/admin/attendance/record/cancellation', body));
    }
  },
  month: (params: Calculation) => response<Summary[]>(getRequest('/admin/attendance/summary', params)),
  salary: (params: Calculation) => response<Summary[]>(getRequest('/admin/attendance/summary/salary', params)),
  freeze: (data: FreezeCommand) => response<number>(putRequest('/admin/attendance/summary/freeze', data)),
  release: (data: FreezeCommand) => response<number>(putRequest('/admin/attendance/summary/release', data)),
};
