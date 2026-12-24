import { getRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { PlanOrder, PlanQuery } from './material-plan-model';

export function queryPlan(params: PlanQuery) {
  return getRequest('/admin/order/material-plan/page', params) as unknown as Promise<ResponseModel<PageResultModel<PlanOrder>>>;
}
