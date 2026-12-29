import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SkuQuery, SkuIdentity, SkuInput, SkuOption, SkuRecord, CandidateQuery } from '/@/api/business/product/sku-model';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';

type Result<T = void> = Promise<ResponseModel<T>>;

export const productPriceApi = {
  page: (query: SkuQuery) => getRequest('/admin/product/price/page', query) as unknown as Result<PageResultModel<SkuRecord>>,
  exportExcel: (query: SkuQuery) => getDownload('/admin/product/price/exports', query),
  detail: (id: Id) => getRequest(`/admin/product/price/${id}`) as unknown as Result<SkuRecord>,
  candidates: (query: CandidateQuery) => getRequest('/admin/product/price/candidates', query) as unknown as Result<PageResultModel<SkuOption>>,
  create: (body: SkuInput & SkuIdentity) => postRequest('/admin/product/price', body) as unknown as Result<Id>,
  update: (body: SkuInput & SkuIdentity) => putRequest('/admin/product/price', body) as unknown as Result,
  batch: (body: Pick<SkuInput, 'tagPrice' | 'outPrice' | 'costPrice'> & { itemId: Id; targets: SkuIdentity[] }) =>
    putRequest('/admin/product/price/batch', body) as unknown as Result,
  approve: (body: SkuIdentity) => putRequest('/admin/product/price/approval', body),
  revoke: (body: SkuIdentity) => putRequest('/admin/product/price/revocation', body),
};
