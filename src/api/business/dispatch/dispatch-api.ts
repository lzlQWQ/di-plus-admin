import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { Dispatch, DispatchQuery, Action, TicketProcess } from '/@/api/business/dispatch/dispatch-model';

const base = '/admin/dispatch/jobs';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
const routes: Record<Action, string> = {
  approve: 'approval',
  revoke: 'revocation',
  confirm: 'confirmation',
  unconfirm: 'withdrawal',
  online: 'start',
  offline: 'completion',
  supplement: 'supplement',
  adjust: 'adjustment',
  handover: 'handover',
  receive: 'receipt',
  rework: 'rework',
  repair: 'repair',
  reverse: 'reversal',
  cancel: 'cancellation',
};

export const dispatchApi = {
  page: (query: DispatchQuery) => response<{ list: Dispatch[]; total: number }>(getRequest(`${base}/page`, query)),
  detail: (id: Id) => response<Dispatch>(getRequest(`${base}/${id}`)),
  ticketProcesses: (ticketId: Id) => response<TicketProcess[]>(getRequest(`${base}/tickets/${ticketId}/processes`)),
  options: (keyword?: string) => response<SelectOption[]>(getRequest(`${base}/options`, { keyword })),
  inspectionOptions: (keyword?: string) => response<SelectOption[]>(getRequest(`${base}/inspection/options`, { keyword })),
  create: (body: Record<string, unknown>) => response<Id>(postRequest(base, body)),
  update: (body: Record<string, unknown>) => response<void>(putRequest(base, body)),
  act: (action: Action, body: Record<string, unknown>) => response<void>(putRequest(`${base}/${routes[action]}`, body)),
};
