import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Action, Group, Input, Settlement } from '/@/api/business/finance/settlement/settlement-model';
import { getRequest, postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';

const operations = {
  sale: {
    closeSettlement: (body: Input) => postRequest('/admin/finance/settlement/sale/closeSettlement', body),
    reopenSettlement: (body: Input) => postRequest('/admin/finance/settlement/sale/reopenSettlement', body),
    transferSettlement: (body: Input) => postRequest('/admin/finance/settlement/sale/transferSettlement', body),
    reviewSettlement: (body: Input) => postRequest('/admin/finance/settlement/sale/reviewSettlement', body),
    unreviewSettlement: (body: Input) => postRequest('/admin/finance/settlement/sale/unreviewSettlement', body),
    cancelSettlement: (body: Input) => postRequest('/admin/finance/settlement/sale/cancelSettlement', body),
  },
  coop: {
    generateFee: (body: Input) => postRequest('/admin/finance/settlement/coop/generateFee', body),
    adjustSettlement: (body: Input) => postRequest('/admin/finance/settlement/coop/adjustSettlement', body),
    reviewSettlement: (body: Input) => postRequest('/admin/finance/settlement/coop/reviewSettlement', body),
    unreviewSettlement: (body: Input) => postRequest('/admin/finance/settlement/coop/unreviewSettlement', body),
    paySettlement: (body: Input) => postRequest('/admin/finance/settlement/coop/paySettlement', body),
    reversePayment: (body: Input) => postRequest('/admin/finance/settlement/coop/reversePayment', body),
    cancelSettlement: (body: Input) => postRequest('/admin/finance/settlement/coop/cancelSettlement', body),
  },
};

export const settlementApi = {
  detail(group: Group, id: Id) {
    const result = group === 'sale' ? getRequest(`/admin/finance/settlement/sale/${id}`) : getRequest(`/admin/finance/settlement/coop/${id}`);
    return result as unknown as Promise<ResponseModel<Settlement>>;
  },
  submit(group: Group, action: Action, input: Input) {
    const methods: Partial<Record<Action, (body: Input) => unknown>> = operations[group];
    const method = methods[action];
    if (!method) throw new Error('结算动作与来源不相符');
    return method(input) as Promise<ResponseModel<Id>>;
  },
};
