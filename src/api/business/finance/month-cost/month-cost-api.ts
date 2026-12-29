import type { ResponseModel } from '/@/api/base-model/response-model';
import { getRequest, getDownload, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { NoteValue } from '/@/components/business/report-note/notes';
import type { Change, CostPage, CostQuery, Price } from './month-cost-model';

export const monthCostApi = {
  page: (params: CostQuery) => getRequest('/admin/finance/month-cost/page', params) as unknown as Promise<ResponseModel<CostPage>>,
  exportExcel: (params: CostQuery) => getDownload('/admin/finance/month-cost/exports', params),
  adjust: (data: Change & { prices: Price[] }) => putRequest('/admin/finance/month-cost/prices', data),
  saveNote: (data: Change & { lotId: Id; noteVersion: number; extensions: NoteValue['extensions'] }) =>
    putRequest('/admin/finance/month-cost/notes', data),
  approve: (data: Change) => postRequest('/admin/finance/month-cost/approvals', data),
  revoke: (data: Change) => postRequest('/admin/finance/month-cost/revocations', data),
  close: (data: Change) => postRequest('/admin/finance/month-cost/closures', data),
  reopen: (data: Change) => postRequest('/admin/finance/month-cost/reversals', data),
  lock: (data: Change) => postRequest('/admin/finance/month-cost/locks', data),
  unlock: (data: Change) => postRequest('/admin/finance/month-cost/unlocks', data),
  force: (data: Change) => postRequest('/admin/finance/month-cost/forced-reversals', data),
};
