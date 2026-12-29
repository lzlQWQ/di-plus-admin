import type { SessionRequestConfig } from '/@/lib/axios';
import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PaymentRow, PaymentQuery, Position, PaymentInput } from '/@/api/business/basic/pay-method/pay-method-model';

export const basicPayMethodApi = {
  queryPage: (query: PaymentQuery) =>
    getRequest('/admin/basic/pay-method/page', query) as unknown as Promise<ResponseModel<PageResultModel<PaymentRow>>>,
  queryHistory: (id: Id) =>
    getRequest(`/admin/basic/pay-method/${id}/history`) as unknown as Promise<ResponseModel<Array<{ occurTime: string; operation: string }>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/pay-method/${id}`) as unknown as Promise<ResponseModel<PaymentRow>>,
  create: (body: PaymentInput, config?: SessionRequestConfig) =>
    postRequest('/admin/basic/pay-method', body, config) as unknown as Promise<ResponseModel<Id>>,
  update: (body: PaymentInput & Position, config?: SessionRequestConfig) => putRequest('/admin/basic/pay-method', body, config),
  delete: (body: Position) => deleteRequest('/admin/basic/pay-method', body),
  categories: () => getRequest('/admin/basic/pay-method/categories') as unknown as Promise<ResponseModel<PaymentRow[]>>,
  move: (body: Position & Pick<PaymentRow, 'parentId' | 'sortOrder'>) => putRequest('/admin/basic/pay-method/position', body),
};
