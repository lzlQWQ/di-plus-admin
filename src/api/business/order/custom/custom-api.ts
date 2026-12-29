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
  transition: (op: Action, { id, version }: CustomOrder) => {
    const body = { id, version };
    // 逐项核对 Controller 的实际路径，避免动态动作被当作详情主键匹配。
    const requests = {
      technical: () => putRequest(`${base}/technical-snapshot`, body),
      submit: () => putRequest(`${base}/submit`, body),
      withdraw: () => putRequest(`${base}/withdraw`, body),
      approve: () => putRequest(`${base}/approve`, body),
      unapprove: () => putRequest(`${base}/unapprove`, body),
      finance: () => putRequest(`${base}/finance`, body),
      unfinance: () => putRequest(`${base}/unfinance`, body),
      produce: () => putRequest(`${base}/produce`, body),
      reverse: () => putRequest(`${base}/reverse`, body),
      cancel: () => putRequest(`${base}/cancel`, body),
    } satisfies Record<Action, () => unknown>;
    return response<Id>(requests[op]());
  },
};
