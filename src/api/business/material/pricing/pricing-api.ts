import { getRequest, postRequest, putRequest, getDownload } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { MatchQuery, MaterialPricingVO, PriceHistory, PricingConditions, PricingKey, PricingPatch, PricingQuery } from './pricing-model';

const base = '/admin/material/pricing';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;

export const materialPricingApi = {
  queryPage: (params: PricingQuery) => response<PageResultModel<MaterialPricingVO>>(getRequest(`${base}/page`, params)),
  queryDetail: (id: Id) => response<MaterialPricingVO>(getRequest(`${base}/${id}`)),
  create: (body: PricingPatch) => response<Id>(postRequest(base, body)),
  update: (body: PricingPatch & PricingKey) => response<Id | null>(putRequest(base, body)),
  approve: (body: PricingKey) => response<void>(putRequest(`${base}/approvals`, body)),
  disable: (body: PricingKey) => response<void>(putRequest(`${base}/disables`, body)),
  matches: (params: MatchQuery) => response<MaterialPricingVO | null>(getRequest(`${base}/matches`, params)),
  history: (params: PricingConditions) => response<PriceHistory[]>(getRequest(`${base}/history`, params)),
  exportExcel: (params: PricingQuery) => getDownload(`${base}/exports`, params),
};
