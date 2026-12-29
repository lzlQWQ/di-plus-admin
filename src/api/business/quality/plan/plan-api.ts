import { getDownload, getRequest, putRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { PlanQuery, PlanMatch, PlanPayload, PlanFields, PlanVersion, QualityPlanVO } from './plan-model';

const base = '/admin/quality/plan';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const qualityPlanApi = {
  page: (query: PlanQuery) => response<PageResultModel<QualityPlanVO>>(getRequest(`${base}/page`, query)),
  detail: (id: Id) => response<QualityPlanVO>(getRequest(`${base}/${id}`)),
  history: (id: Id) => response<{ time: string; action: string }[]>(getRequest(`${base}/${id}/history`)),
  match: (params: PlanMatch) => response<QualityPlanVO | null>(getRequest(`${base}/matches`, params)),
  baselines: (samplingLevel: string, qualityLevel: string) =>
    response<PlanFields[]>(getRequest(`${base}/baselines`, { samplingLevel, qualityLevel })),
  exportExcel: (params: PlanQuery) => getDownload(`${base}/exports`, params) as Promise<void>,
  create: (data: PlanPayload, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(base, data, config)),
  update: (data: PlanVersion & PlanPayload, config?: Parameters<typeof putRequest>[2]) => response<Id>(putRequest(base, data, config)),
  copies: (data: { rows: PlanVersion[]; customerId: Id; effectiveDate: string }) => response<Id[]>(postRequest(`${base}/copies`, data)),
  publish: ({ id, version }: PlanVersion) => response<Id>(putRequest(`${base}/publications`, { id, version })),
};
