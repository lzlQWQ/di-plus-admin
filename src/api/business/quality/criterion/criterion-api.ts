import { getDownload, getRequest, putRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { CriterionQuery, CriterionPayload, CriterionTreeCopy, CriterionVersion, QualityCriterionVO } from './criterion-model';

const base = '/admin/quality/criterion';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const qualityCriterionApi = {
  page: (query: CriterionQuery) => response<PageResultModel<QualityCriterionVO>>(getRequest(`${base}/page`, query)),
  detail: (id: Id) => response<QualityCriterionVO>(getRequest(`${base}/${id}`)),
  selection: ({ id, version }: CriterionVersion) => response<QualityCriterionVO[]>(getRequest(`${base}/${id}/selection`, { version })),
  history: (id: Id) => response<{ time: string; action: string }[]>(getRequest(`${base}/${id}/history`)),
  exportExcel: (params: CriterionQuery) => getDownload(`${base}/exports`, params) as Promise<void>,
  create: (data: CriterionPayload | CriterionTreeCopy, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(base, data, config)),
  update: (data: CriterionVersion & CriterionPayload, config?: Parameters<typeof putRequest>[2]) => response<Id>(putRequest(base, data, config)),
  status: ({ id, version, disabledFlag }: QualityCriterionVO) =>
    response<Id>(putRequest(`${base}/status`, { id, version, disabledFlag: !disabledFlag })),
};
