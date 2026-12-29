import { getRequest, postRequest, putRequest, getDownload } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type {
  DevelopmentVO,
  DevelopmentHistory,
  DevelopmentKey,
  DevelopmentPatch,
  DevelopmentQuery,
} from '/@/api/business/material/development/development-model';

const base = '/admin/material/development';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const developmentApi = {
  queryPage: (params: DevelopmentQuery) => response<PageResultModel<DevelopmentVO>>(getRequest(`${base}/page`, params)),
  queryDetail: (id: Id) => response<DevelopmentVO>(getRequest(`${base}/${id}`)),
  history: (id: Id) => response<DevelopmentHistory[]>(getRequest(`${base}/${id}/history`)),
  create: (body: DevelopmentPatch) => response<Id>(postRequest(base, body)),
  update: (body: DevelopmentPatch & DevelopmentKey) => response<void>(putRequest(base, body)),
  approve: (body: DevelopmentKey) => response<void>(putRequest(`${base}/approvals`, body)),
  revoke: (body: DevelopmentKey) => response<void>(putRequest(`${base}/revocations`, body)),
  close: (body: DevelopmentKey) => response<void>(putRequest(`${base}/closures`, body)),
  reopen: (body: DevelopmentKey) => response<void>(putRequest(`${base}/reopenings`, body)),
  exportExcel: (params: DevelopmentQuery) => getDownload(`${base}/exports`, params),
};
