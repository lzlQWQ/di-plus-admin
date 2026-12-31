import { getRequest, putRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { CuttingAction, CuttingPlan, CuttingQuery, CuttingPayload, CuttingSource, CuttingTicket, TicketAction, Excess } from './plan-model';

const base = '/admin/cutting/plan';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const cuttingApi = {
  async excesses(keyword?: string) {
    const result = await response<(Omit<Excess, 'quantity'> & { excessQty: string })[]>(getRequest(`${base}/excesses`, { keyword }));
    return { ...result, data: result.data.map(({ excessQty, ...row }): Excess => ({ ...row, quantity: excessQty })) };
  },
  page: (query: CuttingQuery) => response<PageResultModel<CuttingPlan>>(getRequest(`${base}/page`, query)),
  detail: (id: Id) => response<CuttingPlan>(getRequest(`${base}/${id}`)),
  labels: (id: Id, version: number, ticketIds: Id[]) =>
    response<CuttingPlan>(getRequest(`${base}/${id}/ticket-labels`, { version, ticketIds }, { headers: { 'Cache-Control': 'no-cache' } })),
  sources: (keyword?: string) => response<CuttingSource[]>(getRequest(`${base}/sources`, { keyword })),
  async tickets(keyword?: string) {
    const result = await response<(Omit<CuttingTicket, 'quantity' | 'number'> & { ticketNo: string; ticketQty: string })[]>(
      getRequest(`${base}/tickets`, { keyword })
    );
    return { ...result, data: result.data.map(({ ticketNo, ticketQty, ...row }): CuttingTicket => ({ ...row, number: ticketNo, quantity: ticketQty })) };
  },
  create: (data: CuttingPayload, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(base, data, config)),
  createBatch: (plans: CuttingPayload[], config?: Parameters<typeof postRequest>[2]) =>
    response<Id[]>(postRequest(`${base}/batches`, { plans }, config)),
  update: (data: CuttingPayload, config?: Parameters<typeof putRequest>[2]) => response<Id>(putRequest(base, data, config)),
  act: (action: CuttingAction, payload: TicketAction) => response<Id>(putRequest(`${base}/${action}`, payload)),
};
