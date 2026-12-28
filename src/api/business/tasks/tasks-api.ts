import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Task, TaskQuery, Action } from './tasks-model';

const response = <T>(value: unknown) => value as Promise<ResponseModel<T>>;
const base = '/admin/order/task';
const endpoints = {
  assign: (body) => putRequest(`${base}/assignments`, body),
  receive: (body) => putRequest(`${base}/receipts`, body),
  complete: (body) => putRequest(`${base}/completions`, body),
  cancel: (body) => putRequest(`${base}/cancellations`, body),
  remind: (body) => putRequest(`${base}/reminders`, body),
} satisfies Record<Action, (body: Record<string, unknown>) => ReturnType<typeof putRequest>>;
export const taskApi = {
  options: (keyword?: string, id?: Id) => response<{ id: Id; orderNo: string }[]>(getRequest('/admin/order/task/options', { keyword, id })),
  history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`/admin/order/task/${id}/history`)),
  page: (params: TaskQuery) => response<{ list: Task[]; total: number }>(getRequest('/admin/order/task/page', params)),
  detail: (id: Id) => response<Task>(getRequest(`/admin/order/task/${id}`)),
  save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
    response<Id>(body.id ? putRequest(base, body, config) : postRequest(base, body, config)),
  action: (op: Action, body: Record<string, unknown>) => response<Id>(endpoints[op](body)),
  exportExcel: (params: TaskQuery) => getDownload('/admin/order/task/exports', params),
};
