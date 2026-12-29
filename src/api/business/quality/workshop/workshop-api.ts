import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Action, Workshop, Query, Change, Summary } from './workshop-model';

const base = '/admin/quality/workshop';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
const actions = {
  assign: (body: Change) => putRequest(`${base}/assign`, body),
  confirm: (body: Change) => putRequest(`${base}/confirm`, body),
  result: (body: Change) => putRequest(`${base}/result`, body),
  reverse: (body: Change) => putRequest(`${base}/reverse`, body),
  void: (body: Change) => putRequest(`${base}/void`, body),
};
export const workshopApi = {
  page: (params: Query) => response<{ list: Workshop[]; total: number }>(getRequest(`${base}/page`, params)),
  detail: (id: Id) => response<Workshop>(getRequest(`${base}/${id}`)),
  history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`${base}/${id}/history`)),
  summary: (params: Query) => response<Summary[]>(getRequest(`${base}/summary`, params)),
  exportExcel: (params: Query) => getDownload(`${base}/export`, params),
  save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
    response<Id>(body.id ? putRequest(base, body, config) : postRequest(base, body, config)),
  transition: (action: Action, body: Change) => response<Id>(actions[action](body)),
};
