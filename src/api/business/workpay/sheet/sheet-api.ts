import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Action, History, Query, Saved, Sheet } from '/@/api/business/workpay/sheet/sheet-model';

const base = '/admin/workpay/sheet';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const workpayApi = {
  page: (query: Query) => response<{ list: Saved[]; total: number }>(getRequest(`${base}/page`, query)),
  detail: (id: string) => response<Saved>(getRequest(`${base}/${id}`)),
  history: (id: string) => response<History[]>(getRequest(`${base}/${id}/history`)),
  save: (body: Sheet, config?: Parameters<typeof postRequest>[2]) =>
    response<string>(body.id ? putRequest(base, body, config) : postRequest(base, body, config)),
  adjust: (data: { id: string; version: number; itemId: string; price: string; reason: string }) =>
    response<string>(putRequest(`${base}/adjust`, data)),
  transition: (action: Action, { id, version }: Saved) => response<string>(putRequest(`${base}/${action}`, { id, version })),
  exportExcel: (query: Query) => getDownload(`${base}/exports`, query),
};
