import { getRequest, putRequest } from '/@/lib/axios';
import type { SessionSnapshot } from '/@/lib/session-response';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { ExternalModule, ExternalRecord, ExternalRecordQuery, ExternalRecordUpdate } from './external-record-model';

const result = <T>(promise: unknown) => promise as Promise<ResponseModel<T>>;
export const externalRecordApi = {
  modules: () => result<ExternalModule[]>(getRequest('/admin/external-record/modules')),
  page: (kind: string, query: ExternalRecordQuery) =>
    result<PageResultModel<ExternalRecord>>(getRequest(`/admin/external-record/${encodeURIComponent(kind)}/page`, query)),
  detail: (kind: string, id: Id) => result<ExternalRecord>(getRequest(`/admin/external-record/${encodeURIComponent(kind)}/${id}`)),
  // 保存结果不明时只读回查。网络异常由核对区提示，原请求的错误提示不再重复弹出。
  reread: (kind: string, id: Id, sessionSnapshot: SessionSnapshot) =>
    result<ExternalRecord>(
      getRequest(`/admin/external-record/${encodeURIComponent(kind)}/${id}`, undefined, { sessionSnapshot, timeout: 10000, backgroundProbe: true })
    ),
  update: (kind: string, input: ExternalRecordUpdate) => putRequest(`/admin/external-record/${encodeURIComponent(kind)}/local`, input),
};
