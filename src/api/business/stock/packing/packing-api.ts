import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { BundleAction, PackingAction, Plan } from '/@/api/business/stock/packing/packing-model';

const base = '/admin/stock/packing';
const result = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const packingApi = {
  page: (query: object) => result<{ list: Plan[]; total: number }>(getRequest('/admin/stock/packing/page', query)),
  detail: (id: Id) => result<Plan>(getRequest(`${base}/${id}`)),
  labels: (id: Id) => result<Plan>(getRequest(`${base}/${id}/labels`)),
  history: (id: Id) => result<{ occurTime: string; operation: string }[]>(getRequest(`${base}/${id}/history`)),
  create: (body: object) => result<Id>(postRequest(base, body)),
  update: (body: object) => result<Id>(putRequest(base, body)),
  bundle: (operation: BundleAction, plans: Plan[], codes: string[]) => {
    const input = { plans: plans.map(({ id, version }) => ({ id, version })), codes };
    return result<string>(
      operation === 'combine'
        ? putRequest('/admin/stock/packing/actions/combine', input)
        : putRequest('/admin/stock/packing/actions/uncombine', input)
    );
  },
  action: (name: PackingAction, body: object) => {
    const actions = {
      suspend: () => putRequest('/admin/stock/packing/actions/suspend', body),
      resume: () => putRequest('/admin/stock/packing/actions/resume', body),
      stop: () => putRequest('/admin/stock/packing/actions/stop', body),
      start: () => putRequest('/admin/stock/packing/actions/start', body),
      scan: () => putRequest('/admin/stock/packing/actions/scan', body),
      unpack: () => putRequest('/admin/stock/packing/actions/unpack', body),
      regroup: () => putRequest('/admin/stock/packing/actions/regroup', body),
      seal: () => putRequest('/admin/stock/packing/actions/seal', body),
      open: () => putRequest('/admin/stock/packing/actions/open', body),
      inspect: () => putRequest('/admin/stock/packing/actions/inspect', body),
      post: () => putRequest('/admin/stock/packing/actions/post', body),
      reverse: () => putRequest('/admin/stock/packing/actions/reverse', body),
      cancel: () => putRequest('/admin/stock/packing/actions/cancel', body),
    };
    return result<Id>(actions[name]());
  },
};
