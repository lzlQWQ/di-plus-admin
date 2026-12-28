import { getDownload, getRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { CostQuery, CostRow, CostUpdate } from './cost-model';

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const costApi = {
  page: (query: CostQuery) => response<PageResultModel<CostRow>>(getRequest('/admin/mps/cost/page', query)),
  detail: (id: Id) => response<CostRow>(getRequest(`/admin/mps/cost/${id}`)),
  history: (id: Id) => response<CostRow[]>(getRequest(`/admin/mps/cost/${id}/history`)),
  confirm: (body: CostUpdate) => response<void>(postRequest('/admin/mps/cost/confirm', body)),
  revoke: (body: CostUpdate) => response<void>(postRequest('/admin/mps/cost/revoke', body)),
  exportExcel: (query: CostQuery) => getDownload('/admin/mps/cost/exports', query),
};
