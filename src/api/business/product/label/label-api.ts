import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Draft, Identity, Query, Sheet } from '/@/api/business/product/label/label-model';
import type { Id } from '/@/types/id';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';

type Result<T = void> = Promise<ResponseModel<T>>;
export const labelApi = {
  page: (query: Query) => getRequest('/admin/product/label/page', query) as unknown as Result<PageResultModel<Sheet>>,
  detail: (id: Id) => getRequest(`/admin/product/label/${id}`) as unknown as Result<Sheet>,
  create: (body: Draft) => postRequest('/admin/product/label', body) as unknown as Result<Id>,
  update: (body: Draft & Identity) => putRequest('/admin/product/label', body) as unknown as Result,
  approve: (body: Identity) => putRequest('/admin/product/label/approval', body) as unknown as Result,
  revoke: (body: Identity) => putRequest('/admin/product/label/revocation', body) as unknown as Result,
  clear: (body: Identity) => putRequest('/admin/product/label/clearance', body) as unknown as Result,
  remove: (body: Identity) => putRequest('/admin/product/label/removal', body) as unknown as Result,
  print: (body: Identity) => putRequest('/admin/product/label/simulation', body) as unknown as Result<Sheet>,
  reprint: (body: Identity) => putRequest('/admin/product/label/reprint', body) as unknown as Result<Sheet>,
};
