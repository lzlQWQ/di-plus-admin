import type { ResponseModel } from '/@/api/base-model/response-model';
import { getRequest, postRequest } from '/@/lib/axios';

export interface DeliveryPeriod {
  month: string;
  version: number;
}

export interface DeliveryStatus extends DeliveryPeriod {
  closed?: boolean;
  latest?: string;
  count?: number;
  history?: { time: string; operation: string }[];
}

export const deliveryMonthApi = {
  status: (month: string) => getRequest('/admin/stock/delivery-month/status', { month }) as unknown as Promise<ResponseModel<DeliveryStatus>>,
  close: (data: DeliveryPeriod) => postRequest('/admin/stock/delivery-month/closures', data),
  reopen: (data: DeliveryPeriod) => postRequest('/admin/stock/delivery-month/reversals', data),
};
