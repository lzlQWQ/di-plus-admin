import { getRequest, postRequest, putRequest, type SessionRequestConfig } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type {
  ChangeInput,
  ChangeQuery,
  Decision,
  RelationChangeVO,
  RelationQuery,
  RelationVO,
  Versioned,
} from '/@/api/business/srm/relation/relation-model';

type Result<T> = Promise<ResponseModel<T>>;
export const relationApi = {
  attachment: (id: Id, config: SessionRequestConfig) =>
    getRequest(`/admin/srm/relation/changes/${id}/attachment`, undefined, { ...config, responseType: 'blob' }).then((r) => r.data as Blob),
  queryPage: (query: RelationQuery) => getRequest('/admin/srm/relation/page', query) as unknown as Result<PageResultModel<RelationVO>>,
  queryDetail: (id: Id) => getRequest(`/admin/srm/relation/${id}`) as unknown as Result<RelationVO>,
  archive: (archiveId: Id) => getRequest(`/admin/srm/relation/archive/${archiveId}`) as unknown as Result<RelationVO[]>,
  impact: (id: Id) => getRequest(`/admin/srm/relation/${id}/impact`) as unknown as Result<RelationChangeVO>,
  changes: (query: ChangeQuery) => getRequest('/admin/srm/relation/changes/page', query) as unknown as Result<PageResultModel<RelationChangeVO>>,
  change: (id: Id) => getRequest(`/admin/srm/relation/changes/${id}`) as unknown as Result<RelationChangeVO>,
  apply(body: ChangeInput, config: SessionRequestConfig) {
    switch (body.action) {
      case 'ADD':
        return postRequest('/admin/srm/relation/changes/addition', body, config) as unknown as Result<Id>;
      case 'PRIMARY':
        return postRequest('/admin/srm/relation/changes/primary', body, config) as unknown as Result<Id>;
      case 'REMOVE':
        return postRequest('/admin/srm/relation/changes/removal', body, config) as unknown as Result<Id>;
      case 'RESTORE':
        return postRequest('/admin/srm/relation/changes/restoration', body, config) as unknown as Result<Id>;
      case 'STATE':
        return postRequest('/admin/srm/relation/changes/state', body, config) as unknown as Result<Id>;
      case 'TRANSFER':
        return postRequest('/admin/srm/relation/changes/transfer', body, config) as unknown as Result<Id>;
    }
  },
  accept: (body: Versioned & { decision: Decision; opinion: string }, config: SessionRequestConfig) =>
    putRequest('/admin/srm/relation/acceptance', body, config),
  decide: (body: Versioned & { decision: Decision; opinion: string }, config: SessionRequestConfig) =>
    putRequest('/admin/srm/relation/decision', body, config),
  withdraw: (body: Versioned, config: SessionRequestConfig) => putRequest('/admin/srm/relation/withdrawal', body, config),
  update: (body: Versioned, config: SessionRequestConfig) => putRequest('/admin/srm/relation', body, config),
};
