import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Action, Inspection, Query, Source } from './finished-model';

const base = '/admin/quality/finished';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
const actions = {
  approve: (body) => putRequest(`${base}/approvals`, body),
  unapprove: (body) => putRequest(`${base}/revocations`, body),
  void: (body) => putRequest(`${base}/voids`, body),
} satisfies Record<Action, (body: Pick<Inspection, 'id' | 'version'>) => ReturnType<typeof putRequest>>;
export const finishedApi = {
  page: (params: Query) => response<{ list: Inspection[]; total: number }>(getRequest(`${base}/page`, params)),
  paper: (id: Id) => response<{ title: string; values: (string | null)[] }[]>(getRequest(`${base}/${id}/paper`)),
  detail: (id: Id) => response<Inspection>(getRequest(`${base}/${id}`)),
  history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`${base}/${id}/history`)),
  preview: (source: Source, date: string) =>
    response<Partial<Inspection>>(getRequest(`${base}/preview`, 'parentId' in source ? { parentId: source.parentId, date } : { ...source, date })),
  save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) => {
    if (body.id) return response<Id>(putRequest(base, body, config));
    return response<Id>(body.parentId ? postRequest(`${base}/rechecks`, body, config) : postRequest(base, body, config));
  },
  transition: (op: Action, { id, version }: Inspection) => response<Id>(actions[op]({ id, version })),
  exportExcel: (params: Query) => getDownload(`${base}/exports`, params),
};
