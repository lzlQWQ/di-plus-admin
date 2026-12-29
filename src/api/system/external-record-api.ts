import { getRequest } from '/@/lib/axios';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { ExternalModule, ExternalRecord, ExternalRecordQuery } from './external-record-model';

const result = <T>(promise: unknown) => promise as Promise<ResponseModel<T>>;
export const externalRecordApi = {
  modules: () => result<ExternalModule[]>(getRequest('/admin/external-record/modules')),
  page: (kind: string, query: ExternalRecordQuery) =>
    result<PageResultModel<ExternalRecord>>(getRequest(`/admin/external-record/${encodeURIComponent(kind)}/page`, query)),
  detail: (kind: string, id: Id) => result<ExternalRecord>(getRequest(`/admin/external-record/${encodeURIComponent(kind)}/${id}`)),
};
