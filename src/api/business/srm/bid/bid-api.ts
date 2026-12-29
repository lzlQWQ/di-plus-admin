import { getRequest, postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { BidQuery, BidVO, BidAdd, Operation } from './bid-model';

const base = '/admin/srm/bid';
const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;
export const bidApi = {
  page: (query: BidQuery) => response<PageResultModel<BidVO>>(getRequest(`${base}/page`, query)),
  detail: (id: Id) => response<BidVO>(getRequest(`${base}/${id}`)),
  add: (body: BidAdd, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(base, body, config)),
  assign: (body: Operation) => response<Id>(postRequest(`${base}/assign`, body)),
  withdraw: (body: Operation) => response<Id>(postRequest(`${base}/withdraw`, body)),
  quote: (body: Operation) => response<Id>(postRequest(`${base}/quote`, body)),
  award: (body: Operation) => response<Id>(postRequest(`${base}/award`, body)),
  reopen: (body: Operation) => response<Id>(postRequest(`${base}/reopen`, body)),
  change: (body: Operation) => response<Id>(postRequest(`${base}/change`, body)),
  approve: (body: Operation) => response<Id>(postRequest(`${base}/approve`, body)),
  transfer: (body: Operation) => response<Id>(postRequest(`${base}/transfer`, body)),
  close: (body: Operation) => response<Id>(postRequest(`${base}/close`, body)),
  void: (body: Operation) => response<Id>(postRequest(`${base}/void`, body)),
};
