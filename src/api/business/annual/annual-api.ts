import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Kind, Key, Plan, PlanInput, PlanQuery, Source, Transition } from './annual-model';

const routes: Record<Transition, string> = { approve: 'approval', unapprove: 'revocation', void: 'cancellation' };
type Result<T = void> = Promise<ResponseModel<T>>;
type SaveConfig = Parameters<typeof postRequest>[2];

export function annualApi(kind: Kind) {
  const base = '/admin/annual/' + kind;
  return {
    queryPage: (query: PlanQuery) => getRequest(base + '/page', query) as unknown as Result<PageResultModel<Plan>>,
    queryDetail: (id: Id) => getRequest(base + '/' + id) as unknown as Result<Plan>,
    add: (input: PlanInput, config?: SaveConfig) => postRequest(base, input, config) as unknown as Result<Id>,
    update: (input: PlanInput & Key, config?: SaveConfig) => putRequest(base, input, config) as unknown as Result<Id>,
    options: (source: Source, keyword?: string, parentId?: Id) =>
      getRequest(base + '/options', { source, parentId, keyword }) as unknown as Result<SelectOption[]>,
    transition: (action: Transition, input: Key) => putRequest(base + '/' + routes[action], input) as unknown as Result,
    exportLines: (id: Id) => getDownload(base + '/' + id + '/lines/exports', {}),
    exportExcel: (query: PlanQuery) => getDownload(base + '/exports', query),
  };
}

export const generateItems = (input: Key & { lineIds: Id[] }) =>
  postRequest('/admin/annual/allocation/items', input) as unknown as Result;
