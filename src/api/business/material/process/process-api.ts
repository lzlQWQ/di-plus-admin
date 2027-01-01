import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { MaterialProcess, OwnerKind, ProcessKey, ProcessOption, ProcessPatch, ProcessQuery, ProcessSource, ProcessTransfer, ReferenceKey } from './process-model';

const response = <T = void>(req: unknown) => req as Promise<ResponseModel<T>>;
const base = '/admin/material/process';
export const materialProcessApi = {
  queryPage: (query: ProcessQuery) => response<PageResultModel<MaterialProcess>>(getRequest(`${base}/page`, query)),
  queryDetail: (id: Id) => response<MaterialProcess>(getRequest(`${base}/${id}`)),
  options: (field: ReferenceKey, source: ProcessSource, keyword?: string) =>
    response<ProcessOption[]>(getRequest(`${base}/options/${field}`, { source, keyword })),
  owner: (ownerKind: OwnerKind, id: Id) => response<ProcessOption>(getRequest(`${base}/owners/${id}`, { ownerKind })),
  add: (input: ProcessPatch, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(base, input, config)),
  update: (input: ProcessPatch & ProcessKey, config?: Parameters<typeof putRequest>[2]) => response(putRequest(base, input, config)),
  delete: (input: ProcessKey) => response(deleteRequest(base, input)),
  approve: (input: ProcessKey) => response(putRequest(`${base}/approve`, input)),
  unapprove: (input: ProcessKey) => response(putRequest(`${base}/unapprove`, input)),
  transfer: (input: ProcessTransfer) => response<Id>(putRequest(`${base}/transfer`, input)),
  exportExcel: (query: ProcessQuery) => getDownload(`${base}/exports`, query),
};
