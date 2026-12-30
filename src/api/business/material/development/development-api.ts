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
  DevelopmentSource,
  TemporaryInput,
  TemporaryPatch,
  TemporaryQuery,
  TemporaryVO,
  DevelopmentReview,
  DevelopmentArchive,
} from '/@/api/business/material/development/development-model';

const base = '/admin/material/development';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const developmentApi = {
  queryPage: (params: DevelopmentQuery) => response<PageResultModel<DevelopmentVO>>(getRequest(`${base}/page`, params)),
  queryDetail: (id: Id) => response<DevelopmentVO>(getRequest(`${base}/${id}`)),
  history: (id: Id) => response<DevelopmentHistory[]>(getRequest(`${base}/${id}/history`)),
  source: (id: Id, editing: boolean) => response<DevelopmentSource>(getRequest(`${base}/sources/${id}`, { editing })),
  temporaryPage: (params: TemporaryQuery) => response<PageResultModel<TemporaryVO>>(getRequest(`${base}/temporaries/page`, params)),
  temporaryDetail: (id: Id) => response<TemporaryVO>(getRequest(`${base}/temporaries/${id}`)),
  createTemporary: (body: TemporaryInput) => response<Id>(postRequest(`${base}/temporaries`, body)),
  updateTemporary: (body: TemporaryPatch & DevelopmentKey) => response<void>(putRequest(`${base}/temporaries`, body)),
  create: (body: DevelopmentPatch, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(base, body, config)),
  update: (body: DevelopmentPatch & DevelopmentKey, config?: Parameters<typeof putRequest>[2]) => response<void>(putRequest(base, body, config)),
  lineApprove: (body: DevelopmentReview) => response<void>(putRequest(`${base}/lines/approvals`, body)),
  lineReject: (body: DevelopmentReview) => response<void>(putRequest(`${base}/lines/rejections`, body)),
  archive: (body: DevelopmentArchive) => response<void>(putRequest(`${base}/lines/archives`, body)),
  approve: (body: DevelopmentKey) => response<void>(putRequest(`${base}/approvals`, body)),
  revoke: (body: DevelopmentKey) => response<void>(putRequest(`${base}/revocations`, body)),
  close: (body: DevelopmentKey) => response<void>(putRequest(`${base}/closures`, body)),
  reopen: (body: DevelopmentKey) => response<void>(putRequest(`${base}/reopenings`, body)),
  exportExcel: (params: DevelopmentQuery) => getDownload(`${base}/exports`, params),
};
