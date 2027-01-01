import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Assignment, Choice, Key, Plan, PlanInput, PlanQuery, Selection, Source, Step, Trace, Transition } from './plan-model';

const base = '/admin/workstation/plan';
type Result<T = void> = Promise<ResponseModel<T>>;
type SaveConfig = Parameters<typeof postRequest>[2];
const transitions: Record<Transition, (input: Key) => Result> = {
  approve: (input) => putRequest(`${base}/approval`, input) as unknown as Result,
  unapprove: (input) => putRequest(`${base}/revocation`, input) as unknown as Result,
  void: (input) => putRequest(`${base}/cancellation`, input) as unknown as Result,
};

export const planApi = {
  queryPage: (query: PlanQuery) => getRequest(`${base}/page`, query) as unknown as Result<PageResultModel<Plan>>,
  queryDetail: (id: Id) => getRequest(`${base}/${id}`) as unknown as Result<Plan>,
  add: (input: PlanInput, config?: SaveConfig) => postRequest(base, input, config) as unknown as Result<Id>,
  update: (input: PlanInput & Key, config?: SaveConfig) => putRequest(base, input, config) as unknown as Result<Id>,
  options: (source: Source, keyword?: string, ownerId?: Id, borrowed?: boolean) =>
    getRequest(`${base}/options`, { source, ownerId, borrowed, keyword }) as unknown as Result<SelectOption[]>,
  operations: (mpsId: Id) => getRequest(`${base}/operations`, { mpsId }) as unknown as Result<{ version: number; steps: Step[] }>,
  preview: (sourceId: Id, sourceVersion: number, mpsId: Id, skipBorrowed: boolean, append: boolean) =>
    getRequest(`${base}/copies/preview`, { sourceId, sourceVersion, mpsId, skipBorrowed, append }) as unknown as
      Result<{ targetId?: Id; targetVersion?: number; assignments: Assignment[] }>,
  copy: (sourceId: Id, sourceVersion: number, target: PlanInput, skipBorrowed: boolean, config?: SaveConfig) =>
    postRequest(`${base}/copies`, { sourceId, sourceVersion, target, skipBorrowed }, config) as unknown as Result<Id>,
  append: (sourceId: Id, sourceVersion: number, target: PlanInput & Key, skipBorrowed: boolean, config?: SaveConfig) =>
    putRequest(`${base}/copies`, { sourceId, sourceVersion, target, skipBorrowed }, config) as unknown as Result<Id>,
  transition: (action: Transition, input: Key) => transitions[action](input),
  choices: (ticketId: Id, operationId: Id, filter: { employeeId: Id } | { stepId: Id }) =>
    getRequest(`${base}/dispatch-lines`, { ticketId, operationId, ...filter }) as unknown as Result<Choice[]>,
  trace: (id: Id) => getRequest(`${base}/dispatches/${id}`) as unknown as Result<Trace[]>,
  dispatch: (selection: Selection, job: Record<string, unknown>) =>
    postRequest(`${base}/dispatches`, { ...selection, job }) as unknown as Result<Id>,
  exportLines: (id: Id) => getDownload(`${base}/${id}/lines/exports`, {}),
  exportExcel: (query: PlanQuery) => getDownload(`${base}/exports`, query),
};
