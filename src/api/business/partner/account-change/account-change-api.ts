import type { SessionRequestConfig } from '/@/lib/axios';
import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PaymentRow, PaymentQuery, Position, PaymentInput } from '/@/api/business/basic/pay-method/pay-method-model';

export const partnerAccountChangeApi = {
  queryPage: (query: PaymentQuery) =>
    getRequest('/admin/partner/account-change/page', query) as unknown as Promise<ResponseModel<PageResultModel<PaymentRow>>>,
  queryHistory: (id: Id) =>
    getRequest(`/admin/partner/account-change/${id}/history`) as unknown as Promise<ResponseModel<Array<{ occurTime: string; operation: string }>>>,
  plaintext: (id: Id) => getRequest(`/admin/partner/account-change/${id}/plaintext`) as unknown as Promise<ResponseModel<PaymentRow>>,
  queryDetail: (id: Id) => getRequest(`/admin/partner/account-change/${id}`) as unknown as Promise<ResponseModel<PaymentRow>>,
  create: (body: PaymentInput, config?: SessionRequestConfig) =>
    postRequest('/admin/partner/account-change', body, config) as unknown as Promise<ResponseModel<Id>>,
  update: (body: PaymentInput & Position, config?: SessionRequestConfig) => putRequest('/admin/partner/account-change', body, config),
  delete: (body: Position) => deleteRequest('/admin/partner/account-change', body),
  approve: (body: Position) => putRequest('/admin/partner/account-change/approval', body),
  revoke: (body: Position) => putRequest('/admin/partner/account-change/revocation', body),
};
