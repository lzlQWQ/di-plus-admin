import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Candidate, DocumentRow, Persisted } from '/@/api/business/stock/transport/transport-model';
import type { actions } from '/@/constants/business/stock/transport/transport-const';

const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;
export const transportApi = {
  page: (params: object) => response<{ list: Persisted[]; total: number }>(getRequest('/admin/stock/transport/page', params)),
  detail: (id: Id) => response<Persisted>(getRequest(`/admin/stock/transport/${id}`)),
  ticket: (id: Id) => response<Persisted>(getRequest(`/admin/stock/transport/${id}/ticket`)),
  history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`/admin/stock/transport/${id}/history`)),
  sources: (sourceType: string, keyword?: string, warehouseId?: Id) =>
    response<Candidate[]>(getRequest('/admin/stock/transport/sources', { sourceType, keyword, warehouseId })),
  save: (input: DocumentRow, config?: Parameters<typeof postRequest>[2]) =>
    response<Id>(input.id ? putRequest('/admin/stock/transport', input, config) : postRequest('/admin/stock/transport', input, config)),
  execute: (action: keyof typeof actions, { id, version }: Persisted) =>
    response<Id>(putRequest(`/admin/stock/transport/${action}`, { id, version })),
};
