import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Entry, Kind, Query, Save, Subject } from '/@/api/business/finance/accounting/accounting-model';
const data = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
const routes = {
  book: {
    page: (params: Query) => getRequest('/admin/accounting/book/page', params),
    detail: (id: Id) => getRequest(`/admin/accounting/book/${id}`),
    history: (id: Id) => getRequest(`/admin/accounting/book/${id}/history`),
    update: (body: Partial<Entry>) => putRequest('/admin/accounting/book', body),
    add: (body: Partial<Entry>) => postRequest('/admin/accounting/book', body),
    actions: {
      enable: (body: object) => putRequest('/admin/accounting/book/enable', body),
      disable: (body: object) => putRequest('/admin/accounting/book/disable', body),
    },
  },
  template: {
    page: (params: Query) => getRequest('/admin/accounting/template/page', params),
    detail: (id: Id) => getRequest(`/admin/accounting/template/${id}`),
    history: (id: Id) => getRequest(`/admin/accounting/template/${id}/history`),
    update: (body: Partial<Entry>) => putRequest('/admin/accounting/template', body),
    add: (body: Partial<Entry>) => postRequest('/admin/accounting/template', body),
    actions: {
      enable: (body: object) => putRequest('/admin/accounting/template/enable', body),
      disable: (body: object) => putRequest('/admin/accounting/template/disable', body),
    },
  },
  voucher: {
    page: (params: Query) => getRequest('/admin/accounting/voucher/page', params),
    detail: (id: Id) => getRequest(`/admin/accounting/voucher/${id}`),
    history: (id: Id) => getRequest(`/admin/accounting/voucher/${id}/history`),
    update: (body: Partial<Entry>) => putRequest('/admin/accounting/voucher', body),
    add: (body: Partial<Entry>) => postRequest('/admin/accounting/voucher', body),
    actions: {
      approve: (body: object) => putRequest('/admin/accounting/voucher/approve', body),
      unapprove: (body: object) => putRequest('/admin/accounting/voucher/unapprove', body),
      batchApprove: (body: object) => putRequest('/admin/accounting/voucher/batchApprove', body),
      batchUnapprove: (body: object) => putRequest('/admin/accounting/voucher/batchUnapprove', body),
      upload: (body: object) => putRequest('/admin/accounting/voucher/upload', body),
      retry: (body: object) => putRequest('/admin/accounting/voucher/retry', body),
      withdraw: (body: object) => putRequest('/admin/accounting/voucher/withdraw', body),
      void: (body: object) => putRequest('/admin/accounting/voucher/void', body),
    },
  },
};
export const accountingApi = {
  page: (kind: Kind, params: Query) => data<{ list: Entry[]; total: number }>(routes[kind].page(params)),
  detail: (kind: Kind, id: Id) => data<Entry>(routes[kind].detail(id)),
  history: (kind: Kind, id: Id) => data<{ operation: string; occurTime: string }[]>(routes[kind].history(id)),
  save: (kind: Kind, mode: Save, body: Partial<Entry>) => {
    if (mode === 'external') return data<Id>(postRequest('/admin/accounting/voucher/external', body));
    if (mode === 'generate') return data<Id>(postRequest('/admin/accounting/voucher/generate', body));
    return data<Id>(routes[kind][mode](body));
  },
  transition: (kind: Kind, action: string, rows: Entry[], simulateFailure?: boolean) => {
    const items = rows.map(({ id, version }) => ({ id, version }));
    const actions: Record<string, (body: object) => unknown> = routes[kind].actions;
    if (!Object.hasOwn(actions, action)) throw new Error('不支持此凭证操作');
    return data<Id | number>(actions[action](action.startsWith('batch') ? { items } : { ...items[0], simulateFailure }));
  },
  subjects: (print = false) => data<Subject[]>(print ? getRequest('/admin/accounting/subjects/print') : getRequest('/admin/accounting/subjects')),
  move: (row: Subject, parentId?: Id) =>
    data<Id>(putRequest('/admin/accounting/subjects/parent', { id: row.id, version: row.version, parentId: parentId ?? null })),
};
