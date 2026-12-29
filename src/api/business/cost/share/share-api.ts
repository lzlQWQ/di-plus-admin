import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { Query, Sheet, Change, Project } from '/@/api/business/cost/share/share-model';

const result = <T>(call: unknown) => call as Promise<ResponseModel<T>>;
export const costShareApi = {
  page: (params: Query) => result<PageResultModel<Sheet>>(getRequest('/admin/cost/share/page', params)),
  detail: (id: Id) => result<Sheet>(getRequest(`/admin/cost/share/${id}`)),
  allocations: (id: Id) => result<Project[]>(getRequest(`/admin/cost/share/${id}/allocations`)),
  create: (body: Pick<Sheet, 'date' | 'subject' | 'expense' | 'remark' | 'wageId' | 'extensions'>) =>
    result<Id>(postRequest('/admin/cost/share', body)),
  update: (body: Change) => result<void>(putRequest('/admin/cost/share', body)),
  append: (body: Change) => result<void>(putRequest('/admin/cost/share/projects', body)),
  recalculate: (body: Change) => result<void>(putRequest('/admin/cost/share/calculations', body)),
  adjust: (body: Change) => result<void>(putRequest('/admin/cost/share/adjustments', body)),
  approve: (body: Change) => result<void>(putRequest('/admin/cost/share/approvals', body)),
  revoke: (body: Change) => result<void>(putRequest('/admin/cost/share/revocations', body)),
  post: (body: Change) => result<void>(putRequest('/admin/cost/share/postings', body)),
  reverse: (body: Change) => result<void>(putRequest('/admin/cost/share/reversals', body)),
  cancel: (body: Change) => result<void>(putRequest('/admin/cost/share/cancellations', body)),
};
