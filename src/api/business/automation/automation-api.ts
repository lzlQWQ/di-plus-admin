import type { ResponseModel } from '/@/api/base-model/response-model';
import { getRequest, putRequest } from '/@/lib/axios';
import type { AutomationConfig, AutomationUpdate } from './automation-model';

export const automationApi = {
  query: () => getRequest('/admin/automation') as unknown as Promise<ResponseModel<AutomationConfig>>,
  update: (body: AutomationUpdate) => putRequest('/admin/automation', body) as unknown as Promise<ResponseModel<AutomationConfig>>,
};
