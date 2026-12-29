import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Action, CustomOrder, Query } from '/@/api/business/order/custom/custom-model';

const base = '/admin/order/custom';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const customApi = {
  page: (query: Query) => response<{ list: CustomOrder[]; total: number }>(getRequest(`${base}/page`, query)),
  detail: (id: Id) => response<CustomOrder>(getRequest(`${base}/${id}`)),
  history: (id: Id) => response<{ operation: string; occurTime: string }[]>(getRequest(`${base}/${id}/history`)),
  exportExcel: (query: Query) => getDownload(`${base}/exports`, query),
  save: (body: Record<string, unknown>) => response<Id>(body.id ? putRequest(base, body) : postRequest(base, body)),
  transition: (op: Action, { id, version }: CustomOrder) => response<Id>(putRequest(`${base}/${op}`, { id, version })),
};
