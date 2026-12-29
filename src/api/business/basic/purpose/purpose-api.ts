import type { SessionRequestConfig } from '/@/lib/axios';
import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PaymentRow, PaymentQuery, Position, PaymentInput } from '/@/api/business/basic/pay-method/pay-method-model';

export const basicPurposeApi = {
  queryPage: (query: PaymentQuery) =>
    getRequest('/admin/basic/purpose/page', query) as unknown as Promise<ResponseModel<PageResultModel<PaymentRow>>>,
  queryHistory: (id: Id) =>
    getRequest(`/admin/basic/purpose/${id}/history`) as unknown as Promise<ResponseModel<Array<{ occurTime: string; operation: string }>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/purpose/${id}`) as unknown as Promise<ResponseModel<PaymentRow>>,
  create: (body: PaymentInput, config?: SessionRequestConfig) =>
    postRequest('/admin/basic/purpose', body, config) as unknown as Promise<ResponseModel<Id>>,
  update: (body: PaymentInput & Position, config?: SessionRequestConfig) => putRequest('/admin/basic/purpose', body, config),
  delete: (body: Position) => deleteRequest('/admin/basic/purpose', body),
};
