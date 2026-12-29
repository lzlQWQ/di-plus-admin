import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Application, ApplicationDTO, ArchiveType, Decision, Profile, ProfileQuery } from './profile-model';

type Response<T> = Promise<ResponseModel<T>>;
export const profileApi = {
  queryPage: (params: ProfileQuery) => getRequest('/admin/srm/profile/page', params) as unknown as Response<PageResultModel<Profile>>,
  detail: (id: Id, archiveType: ArchiveType) => getRequest(`/admin/srm/profile/${id}`, { archiveType }) as unknown as Response<Profile>,
  changes: (params: ProfileQuery) => getRequest('/admin/srm/profile/changes/page', params) as unknown as Response<PageResultModel<Application>>,
  change: (id: Id) => getRequest(`/admin/srm/profile/changes/${id}`) as unknown as Response<Application>,
  admit: (body: ApplicationDTO) => postRequest('/admin/srm/profile/admissions', body) as unknown as Response<Id>,
  status: (body: ApplicationDTO) => postRequest('/admin/srm/profile/statuses', body) as unknown as Response<Id>,
  submit: (body: ApplicationDTO) => postRequest('/admin/srm/profile/changes', body) as unknown as Response<Id>,
  decide: (body: { id: Id; version: number; decision: Decision; opinion: string }) =>
    putRequest('/admin/srm/profile/decision', body) as unknown as Response<void>,
  finance: (body: { id: Id; version: number; decision: Decision; opinion: string }) =>
    putRequest('/admin/srm/profile/finance', body) as unknown as Response<void>,
  withdraw: (body: { id: Id; version: number }) => putRequest('/admin/srm/profile/withdrawal', body) as unknown as Response<void>,
  update: (body: Pick<Profile, 'id' | 'version' | 'archiveType' | 'extensions'>) =>
    putRequest('/admin/srm/profile', body) as unknown as Response<void>,
};
