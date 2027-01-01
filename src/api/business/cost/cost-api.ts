import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { NoteValue } from '/@/components/business/report-note/notes';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { ClosureUpdate, CostClosure, CostQuery, CostRow, CostUpdate } from './cost-model';

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const costApi = {
  saveNote: (body: NoteValue & { id: string }) => putRequest('/admin/mps/cost/notes', body),
  page: (query: CostQuery) => response<PageResultModel<CostRow>>(getRequest('/admin/mps/cost/page', query)),
  detail: (id: Id) => response<CostRow>(getRequest(`/admin/mps/cost/${id}`)),
  history: (id: Id) => response<CostRow[]>(getRequest(`/admin/mps/cost/${id}/history`)),
  allocations: (id: Id) => response<CostClosure>(getRequest(`/admin/mps/cost/${id}/allocations`)),
  closures: (id: Id) => response<CostClosure[]>(getRequest(`/admin/mps/cost/${id}/closures`)),
  aggregate: (body: ClosureUpdate) => response<void>(putRequest('/admin/mps/cost/allocations', body)),
  close: (body: ClosureUpdate & { reason: string }) => response<void>(putRequest('/admin/mps/cost/closures', body)),
  reopen: (body: ClosureUpdate) => response<void>(putRequest('/admin/mps/cost/reopenings', body)),
  confirm: (body: CostUpdate) => response<void>(postRequest('/admin/mps/cost/confirm', body)),
  revoke: (body: CostUpdate) => response<void>(postRequest('/admin/mps/cost/revoke', body)),
  exportExcel: (query: CostQuery) => getDownload('/admin/mps/cost/exports', query),
};
