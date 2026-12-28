import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Action, Query, Source, Operation, MpsOrder, Execution, ExecutionQuery, SuitCommand, SuitOption } from './order-model';

const base = '/admin/mps/order';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const mpsApi = {
  page: (params: Query) => response<{ list: MpsOrder[]; total: number }>(getRequest(`${base}/page`, params)),
  detail: (id: Id) => response<MpsOrder>(getRequest(`${base}/${id}`)),
  executions: (params: ExecutionQuery) => response<Execution[]>(getRequest(`${base}/executions`, params)),
  sources: (keyword?: string, id?: Id) => response<Source[]>(getRequest(`${base}/options`, { keyword, id })),
  source: (id: Id, excludeId?: Id) => response<Source>(getRequest(`${base}/sources/${id}`, { excludeId })),
  suitCandidates: (productionId: Id) => response<SuitOption[]>(getRequest(`${base}/suit/candidates`, { productionId })),
  splitSuit: (body: SuitCommand) => response<Id[]>(postRequest(`${base}/suit`, body)),
  operations: (keyword?: string) => response<Operation[]>(getRequest(`${base}/operations`, { keyword })),
  save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
    response<Id>(body.id ? putRequest(base, body, config) : postRequest(base, body, config)),
  transition: (op: Action, { id, version }: MpsOrder) => response<Id>(postRequest(`${base}/transitions/${op}`, { id, version })),
  history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`${base}/${id}/history`)),
  exportExcel: (params: Query) => getDownload(`${base}/exports`, params),
};
