import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Task, TaskQuery, Action, BatchAction, batchPatch, ApprovalHistory, Decision, TaskTransfer } from './tasks-model';

const response = <T>(value: unknown) => value as Promise<ResponseModel<T>>;
const base = '/admin/order/task';
const batches = {
  receive: (body) => putRequest(`${base}/batch/receipts`, body),
  complete: (body) => putRequest(`${base}/batch/completions`, body),
  remind: (body) => putRequest(`${base}/batch/reminders`, body),
} satisfies Record<BatchAction, (body: NonNullable<ReturnType<typeof batchPatch>>) => ReturnType<typeof putRequest>>;
const endpoints = {
  assign: (body) => putRequest(`${base}/assignments`, body),
  receive: (body) => putRequest(`${base}/receipts`, body),
  complete: (body) => putRequest(`${base}/completions`, body),
  cancel: (body) => putRequest(`${base}/cancellations`, body),
  remind: (body) => putRequest(`${base}/reminders`, body),
} satisfies Record<Action, (body: Record<string, unknown>) => ReturnType<typeof putRequest>>;
const approvalBase = '/admin/order/task/approvals';
const decisions = {
  approve: (body) => putRequest(`${approvalBase}/agreements`, body),
  reject: (body) => putRequest(`${approvalBase}/rejections`, body),
  restart: (body) => putRequest(`${approvalBase}/restarts`, body),
  retry: (body) => putRequest(`${approvalBase}/retries`, body),
  copy: (body) => putRequest(`${approvalBase}/copies`, body),
} satisfies Record<Decision, (body: object) => ReturnType<typeof putRequest>>;
export const taskApi = {
  approval: (id: Id) => response<ApprovalHistory>(getRequest(`${approvalBase}/${id}`)),
  decide: (op: Decision, body: object) => response<Id>(decisions[op](body)),
  warehouses: (tasks: Pick<Task, 'id' | 'version'>[], warehouseId: Id) =>
    response<Id[]>(putRequest('/admin/order/task/batch/warehouses', { tasks, warehouseId })),
  issue: (kind: 'fabric' | 'accessory', id: Id, version: number) => response<TaskTransfer>(
    kind === 'fabric' ? getRequest(`/admin/order/task/${id}/fabric-issues`, { version }) : getRequest(`/admin/order/task/${id}/accessory-issues`, { version })
  ),
  receipt: (id: Id, version: number, keyword?: string) =>
    response<TaskTransfer>(getRequest(`/admin/order/task/${id}/receipts`, { version, keyword })),
  options: (keyword?: string, id?: Id) => response<{ id: Id; orderNo: string }[]>(getRequest('/admin/order/task/options', { keyword, id })),
  history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`/admin/order/task/${id}/history`)),
  page: (params: TaskQuery) => response<{ list: Task[]; total: number }>(getRequest('/admin/order/task/page', params)),
  detail: (id: Id) => response<Task>(getRequest(`/admin/order/task/${id}`)),
  save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
    response<Id>(body.id ? putRequest(base, body, config) : postRequest(base, body, config)),
  action: (op: Action, body: Record<string, unknown>) => response<Id>(endpoints[op](body)),
  batch: (op: BatchAction, body: NonNullable<ReturnType<typeof batchPatch>>) => response<Id[]>(batches[op](body)),
  exportExcel: (params: TaskQuery) => getDownload('/admin/order/task/exports', params),
};
