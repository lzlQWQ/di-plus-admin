import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Rule, Query, Action } from '/@/api/business/product/price-ratio/price-ratio-model';

type Result<T = void> = Promise<ResponseModel<T>>;
export type RatioLookup = { skuId: Id; skuVersion: number; warehouseId: Id; dispatchType: string; quantity: string };
export type Quote = { basePrice: string; multiple: string; adjustPrice: string; amount: string };
export type Charge = Quote & { id: Id; dispatchId: Id; skuId: Id; quantity: string };
export const priceRatioApi = {
  page: (query: Query) => getRequest('/admin/product/price-ratio/page', query) as unknown as Result<PageResultModel<Rule>>,
  detail: (id: Id) => getRequest(`/admin/product/price-ratio/${id}`) as unknown as Result<Rule>,
  add: (input: Partial<Rule>) => postRequest('/admin/product/price-ratio', input) as unknown as Result<Id>,
  update: (input: Partial<Rule>) => putRequest('/admin/product/price-ratio', input) as unknown as Result,
  remove: (input: Action) => deleteRequest('/admin/product/price-ratio', input) as unknown as Result,
  exportExcel: (query: Query) => getDownload('/admin/product/price-ratio/exports', query),
  enable: (input: Action) => putRequest('/admin/product/price-ratio/activation', input) as unknown as Result,
  disable: (input: Action) => putRequest('/admin/product/price-ratio/suspension', input) as unknown as Result,
  quote: (input: RatioLookup) => getRequest('/admin/product/price-ratio/quotes', input) as unknown as Result<Quote>,
  charge: (dispatchId: Id, lookup: RatioLookup) => postRequest('/admin/product/price-ratio/charges', { dispatchId, lookup }) as unknown as Result<Id>,
  readCharge: (dispatchId: Id) => getRequest('/admin/product/price-ratio/charges', { dispatchId }) as unknown as Result<Charge | null>,
  uncharge: (dispatchId: Id, id: Id) => deleteRequest('/admin/product/price-ratio/charges', { dispatchId, id }) as unknown as Result,
};
