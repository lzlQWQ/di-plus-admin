import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Action, Lot, Option, Query, ReturnBody, SampleRecord, Versioned } from './sample-model';

const base = '/admin/mps/sample';
type Config = Parameters<typeof postRequest>[2];
type Search = { keyword?: string; selectedId?: Id };
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
const batch = (records: Versioned[]) => ({ records: records.map(({ id, version }) => ({ id, version })) });

export const mpsSampleApi = {
  page: (params: Query) => response<{ list: SampleRecord[]; total: number }>(getRequest(`${base}/page`, params)),
  detail: (id: Id) => response<SampleRecord>(getRequest(`${base}/${id}`)),
  options: (field: 'employeeId' | 'warehouseId', params: Search) =>
    response<Option[]>(getRequest(`${base}/options`, { field, ...params })),
  lots: (params: Search & { warehouseId: Id }) => response<Lot[]>(getRequest(`${base}/lots`, params)),
  save: (body: Record<string, unknown>, config?: Config) =>
    response<Id>(body.id ? putRequest(base, body, config) : postRequest(base, body, config)),
  returns: (body: ReturnBody, config?: Config) => response<Id[]>(postRequest(`${base}/returns`, body, config)),
  transition(op: Action, records: Versioned[]) {
    const body = batch(records);
    if (op === 'delete') return response<Id[]>(deleteRequest(base, body));
    if (op === 'approve') return response<Id[]>(putRequest(`${base}/approvals`, body));
    return response<Id[]>(putRequest(`${base}/revocations`, body));
  },
};
