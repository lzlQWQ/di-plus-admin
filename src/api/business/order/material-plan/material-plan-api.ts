import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { PlanAction, PlanOrder, PlanQuery, PlanSelection } from './material-plan-model';

export function queryPlan(params: PlanQuery) {
  return getRequest('/admin/order/material-plan/page', params) as unknown as Promise<ResponseModel<PageResultModel<PlanOrder>>>;
}

export function reviewPlan(action: PlanAction, id: Id, version: number, rows?: PlanSelection[]) {
  const command = rows ? { id, version, rows } : { id, version };
  const routes = {
    approve: () => putRequest('/admin/order/material-plan/approve', command),
    unapprove: () => putRequest('/admin/order/material-plan/unapprove', command),
    confirm: () => putRequest('/admin/order/material-plan/confirm', command),
    unconfirm: () => putRequest('/admin/order/material-plan/unconfirm', command),
    reserve: () => postRequest('/admin/order/material-plan/reservations', command),
  };
  return routes[action]() as unknown as Promise<ResponseModel<Id>>;
}
