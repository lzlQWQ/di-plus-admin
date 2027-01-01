import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Kind, Key, Plan, PlanInput, PlanQuery, Source, Transition } from './annual-model';

const plan = '/admin/annual/plan';
const allocation = '/admin/annual/allocation';
type Result<T = void> = Promise<ResponseModel<T>>;
type SaveConfig = Parameters<typeof postRequest>[2];
const response = <T = void>(request: unknown) => request as Result<T>;

export function annualApi(kind: Kind) {
  if (kind !== 'plan' && kind !== 'allocation') throw new Error('企划单据类型无效');
  const isPlan = kind === 'plan';
  const transitions: Record<Transition, (input: Key) => Result> = {
    approve: (input) => response(isPlan ? putRequest(`${plan}/approval`, input) : putRequest(`${allocation}/approval`, input)),
    unapprove: (input) => response(isPlan ? putRequest(`${plan}/revocation`, input) : putRequest(`${allocation}/revocation`, input)),
    void: (input) => response(isPlan ? putRequest(`${plan}/cancellation`, input) : putRequest(`${allocation}/cancellation`, input)),
  };
  return {
    queryPage: (query: PlanQuery) =>
      response<PageResultModel<Plan>>(isPlan ? getRequest(`${plan}/page`, query) : getRequest(`${allocation}/page`, query)),
    queryDetail: (id: Id) => response<Plan>(isPlan ? getRequest(`${plan}/${id}`) : getRequest(`${allocation}/${id}`)),
    add: (input: PlanInput, config?: SaveConfig) =>
      response<Id>(isPlan ? postRequest(plan, input, config) : postRequest(allocation, input, config)),
    update: (input: PlanInput & Key, config?: SaveConfig) =>
      response<Id>(isPlan ? putRequest(plan, input, config) : putRequest(allocation, input, config)),
    options: (source: Source, keyword?: string, parentId?: Id) => {
      const params = { source, parentId, keyword };
      return response<SelectOption[]>(isPlan ? getRequest(`${plan}/options`, params) : getRequest(`${allocation}/options`, params));
    },
    transition: (action: Transition, input: Key) => transitions[action](input),
    exportLines: (id: Id) =>
      isPlan ? getDownload(`${plan}/${id}/lines/exports`, {}) : getDownload(`${allocation}/${id}/lines/exports`, {}),
    exportExcel: (query: PlanQuery) => isPlan ? getDownload(`${plan}/exports`, query) : getDownload(`${allocation}/exports`, query),
  };
}

export const generateItems = (input: Key & { lineIds: Id[] }) =>
  postRequest('/admin/annual/allocation/items', input) as unknown as Result;
