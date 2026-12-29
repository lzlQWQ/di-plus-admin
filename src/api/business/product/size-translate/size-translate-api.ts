import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Rule, Query, Action } from '/@/api/business/product/price-ratio/price-ratio-model';

type Result<T = void> = Promise<ResponseModel<T>>;
export const sizeTranslateApi = {
  page: (query: Query) => getRequest('/admin/product/size-translate/page', query) as unknown as Result<PageResultModel<Rule>>,
  detail: (id: Id) => getRequest(`/admin/product/size-translate/${id}`) as unknown as Result<Rule>,
  add: (input: Partial<Rule>) => postRequest('/admin/product/size-translate', input) as unknown as Result<Id>,
  update: (input: Partial<Rule>) => putRequest('/admin/product/size-translate', input) as unknown as Result,
  remove: (input: Action) => deleteRequest('/admin/product/size-translate', input) as unknown as Result,
  exportExcel: (query: Query) => getDownload('/admin/product/size-translate/exports', query),
  resolve: (input: { skuId: Id; clothingNotes?: string }) =>
    getRequest('/admin/product/size-translate/translations', input) as unknown as Result<{ translation: string }>,
};
