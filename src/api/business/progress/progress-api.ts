import { getDownload, getRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { ProgressQuery, ProgressRow, UpdateRow } from './progress-model';

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const progressApi = {
  page: (query: ProgressQuery) => response<PageResultModel<ProgressRow>>(getRequest('/admin/order/purchase-progress/page', query)),
  detail: (id: Id) => response<ProgressRow>(getRequest(`/admin/order/purchase-progress/${id}`)),
  history: (id: Id) => response<ProgressRow[]>(getRequest(`/admin/order/purchase-progress/${id}/history`)),
  exportExcel: (query: ProgressQuery) => getDownload('/admin/order/purchase-progress/exports', query),
  remark: (rows: UpdateRow[]) => response<void>(postRequest('/admin/order/purchase-progress/remark', { rows })),
  review: (rows: UpdateRow[]) => response<void>(postRequest('/admin/order/purchase-progress/review', { rows })),
  unreview: (rows: UpdateRow[]) => response<void>(postRequest('/admin/order/purchase-progress/unreview', { rows })),
};
