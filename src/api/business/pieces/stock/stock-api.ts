import { getDownload, getRequest, putRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { Query, PieceVO, Draft, Version } from './stock-model';

const base = '/admin/pieces/stock';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const pieceApi = {
  page: (params: Query) => response<PageResultModel<PieceVO>>(getRequest(`${base}/page`, params)),
  detail: (id: Id) => response<PieceVO>(getRequest(`${base}/${id}`)),
  warehouses: (semi: boolean) => response<PieceVO[]>(getRequest(`${base}/warehouses`, { semi })),
  stock: (ticketId: Id) => response<PieceVO[]>(getRequest(`${base}/stock`, { ticketId })),
  kits: (ticketId: Id) => response<PieceVO[]>(getRequest(`${base}/kits`, { ticketId })),
  exportExcel: (params: Query) => getDownload(`${base}/exports`, params) as Promise<void>,
  update: (data: Draft & Version, config?: Parameters<typeof putRequest>[2]) => response<Id>(putRequest(base, data, config)),
  semiIn: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/semiIn`, data, config)),
  semiOut: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/semiOut`, data, config)),
  semiTransfer: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/semiTransfer`, data, config)),
  semiCount: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/semiCount`, data, config)),
  semiAdjust: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/semiAdjust`, data, config)),
  cutIn: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/cutIn`, data, config)),
  cutOut: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/cutOut`, data, config)),
  cutReturn: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/cutReturn`, data, config)),
  cutTransfer: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/cutTransfer`, data, config)),
  cutIssue: (data: Draft, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(`${base}/cutIssue`, data, config)),
  cutInBatch: (rows: Draft[], config?: Parameters<typeof postRequest>[2]) => response<Id[]>(postRequest(`${base}/cutIn/batches`, { rows }, config)),
  semiInBatch: (rows: Draft[], config?: Parameters<typeof postRequest>[2]) => response<Id[]>(postRequest(`${base}/semiIn/batches`, { rows }, config)),
  approveBatch: (rows: Version[]) => response<Id[]>(putRequest(`${base}/approve/batches`, { rows })),
  unapproveBatch: (rows: Version[]) => response<Id[]>(putRequest(`${base}/unapprove/batches`, { rows })),
  postBatch: (rows: Version[]) => response<Id[]>(putRequest(`${base}/post/batches`, { rows })),
  reverseBatch: (rows: Version[]) => response<Id[]>(putRequest(`${base}/reverse/batches`, { rows })),
  voidBatch: (rows: Version[]) => response<Id[]>(putRequest(`${base}/void/batches`, { rows })),
  approve: ({ id, version }: Version) => response<Id>(putRequest(`${base}/approve`, { id, version })),
  unapprove: ({ id, version }: Version) => response<Id>(putRequest(`${base}/unapprove`, { id, version })),
  post: ({ id, version }: Version) => response<Id>(putRequest(`${base}/post`, { id, version })),
  reverse: ({ id, version }: Version) => response<Id>(putRequest(`${base}/reverse`, { id, version })),
  void: ({ id, version }: Version) => response<Id>(putRequest(`${base}/void`, { id, version })),
};
