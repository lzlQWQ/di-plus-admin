import { getDownload, getRequest, putRequest, postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { IncomingRow, IncomingQuery } from './incoming-model';

type Response<T> = Promise<ResponseModel<T>>;
export const incomingApi = {
  queryPage: (query: IncomingQuery) => getRequest('/admin/stock/incoming/page', query) as unknown as Response<PageResultModel<IncomingRow>>,
  queryDetail: (id: Id) => getRequest('/admin/stock/incoming/' + id) as unknown as Response<IncomingRow>,
  queryOptions: (keyword?: string) => getRequest('/admin/stock/incoming/options', { keyword }) as unknown as Response<SelectOption[]>,
  exportExcel: (query: IncomingQuery) => getDownload('/admin/stock/incoming/exports', query),
  add: (body: object) => postRequest('/admin/stock/incoming', body) as unknown as Response<Id>,
  directReceive: (body: object) => postRequest('/admin/stock/incoming/direct-receipts', body) as unknown as Response<Id>,
  update: (body: object) => putRequest('/admin/stock/incoming', body) as unknown as Response<Id>,
  receive: (body: object) => postRequest('/admin/stock/incoming/receipts', body) as unknown as Response<Id>,
  ship: (body: object) => postRequest('/admin/stock/incoming/shipments', body) as unknown as Response<Id>,
  return: (body: object) => postRequest('/admin/stock/incoming/returns', body) as unknown as Response<Id>,
  settle: (body: object) => postRequest('/admin/stock/incoming/settlements', body) as unknown as Response<Id>,
  approve: (body: object) => putRequest('/admin/stock/incoming/approval', body) as unknown as Response<Id>,
  unapprove: (body: object) => putRequest('/admin/stock/incoming/withdrawal', body) as unknown as Response<Id>,
  post: (body: object) => putRequest('/admin/stock/incoming/posting', body) as unknown as Response<Id>,
  reverse: (body: object) => putRequest('/admin/stock/incoming/reversal', body) as unknown as Response<Id>,
  cancel: (body: object) => putRequest('/admin/stock/incoming/cancellation', body) as unknown as Response<Id>,
};
