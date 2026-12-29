import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { Score, ScoreDraft, ScoreQuery, Application, Approval, Withdrawal, ApplicationStatus } from '/@/api/business/srm/score/score-model';

const base = '/admin/srm/score';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const scoreApi = {
  queryPage: (query: ScoreQuery) => response<PageResultModel<Score>>(getRequest(`${base}/page`, query)),
  queryDetail: (relationId: Id) => response<Score>(getRequest(`${base}/${relationId}`)),
  history: (relationId: Id) => response<Score[]>(getRequest(`${base}/${relationId}/history`)),
  applications: (query: ScoreQuery) => response<PageResultModel<Application>>(getRequest(`${base}/applications/page`, query)),
  application: (id: Id) => response<Application>(getRequest(`${base}/applications/${id}`)),
  preview: (data: ScoreDraft) => response<Application>(postRequest(`${base}/preview`, data)),
  submit: (data: ScoreDraft) => response<Id>(postRequest(`${base}/applications`, data)),
  approve: (data: Approval) => response<ApplicationStatus>(putRequest(`${base}/approval`, data)),
  withdraw: (data: Withdrawal) => response<ApplicationStatus>(putRequest(`${base}/withdrawal`, data)),
  reassign: (data: Withdrawal) => response<void>(putRequest(`${base}/reassignment`, data)),
};
