import { getRequest, postRequest, putRequest, type SessionRequestConfig } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { RuleQuery, RuleAction, RuleInput, RuleVO, Settings } from '/@/api/business/srm/rules/rules-model';

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const rulesApi = {
  page: (query: RuleQuery) => response<PageResultModel<RuleVO>>(getRequest('/admin/srm/rules/page', query)),
  detail: (id: Id) => response<RuleVO>(getRequest(`/admin/srm/rules/${id}`)),
  create: (body: RuleInput, config: SessionRequestConfig) => response<Id>(postRequest('/admin/srm/rules', body, config)),
  trial: (body: RuleAction, config: SessionRequestConfig) => response<RuleVO>(postRequest('/admin/srm/rules/trial', body, config)),
  publish: (body: RuleAction, config: SessionRequestConfig) => response<RuleVO>(putRequest('/admin/srm/rules/publication', body, config)),
  rerun: (body: RuleAction, config: SessionRequestConfig) => response<RuleVO>(putRequest('/admin/srm/rules/recalculation', body, config)),
  settings: () => response<Settings>(getRequest('/admin/srm/rules/settings')),
  updateSettings: (body: Settings, config: SessionRequestConfig) => response<void>(putRequest('/admin/srm/rules/settings', body, config)),
  updateSwitches: (body: Settings, config: SessionRequestConfig) => response<void>(putRequest('/admin/srm/rules/switches', body, config)),
};
