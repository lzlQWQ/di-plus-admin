import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Bill, BillQuery, BillPatch, Review, Action, Charge, Source } from './importbill-model';

async function data<T>(request: unknown) {
  return (await (request as Promise<ResponseModel<T>>)).data;
}

const reviews = {
  approve: (body: Review) => putRequest('/admin/finance/importbill/reviews/approve', body),
  unapprove: (body: Review) => putRequest('/admin/finance/importbill/reviews/unapprove', body),
  void: (body: Review) => putRequest('/admin/finance/importbill/reviews/void', body),
};

export const importBillApi = {
  page: (params: BillQuery) => data<{ list: Bill[]; total: number }>(getRequest('/admin/finance/importbill/page', params)),
  detail: (id: Id) => data<Bill>(getRequest(`/admin/finance/importbill/${id}`)),
  sources: (keyword: string, page: number) => data<Source[]>(getRequest('/admin/finance/importbill/sources', { keyword, page })),
  origin: (feeId: Id) => data<{ id: Id; number: string } | null>(getRequest(`/admin/finance/importbill/origins/${feeId}`)),
  history: (id: Id) => data<{ operation: string; occurTime: string }[]>(getRequest(`/admin/finance/importbill/${id}/history`)),
  save: (body: BillPatch) => data<Id>(body.id ? putRequest('/admin/finance/importbill', body) : postRequest('/admin/finance/importbill', body)),
  review: (action: Action, body: Review) => data<Id>(reviews[action](body)),
  charge: (body: Charge) => data<Id>(postRequest('/admin/finance/importbill/charges', body)),
};
