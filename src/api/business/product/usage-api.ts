import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import { getRequest } from '/@/lib/axios';
import type { SessionSnapshot } from '/@/lib/session-response';
import type { StockVariant } from '/@/api/business/stock/stock-report-api';
import type { Id } from '/@/types/id';

export const usageTargets = {
  productItem: [
    'productionOrder',
    'supplyBom',
    'cooperationProcess',
    'stockFinished',
    'salesOrder',
    'stockSelfin',
    'stockAllocate',
    'stockSale',
    'stockSalereturn',
    'productBarcode',
    'productPrice',
  ],
  materialItem: ['productItem', 'productionOrder', 'materialPlan', 'fabricRequisition', 'fabricPurchase', 'supplyFabricQuality'],
  materialAccessory: ['productItem', 'productionOrder', 'materialPlan', 'accessoryRequisition', 'accessoryPurchase', 'supplyAccessoryQuality'],
} as const;
export type UsageSource = keyof typeof usageTargets;
export type UsageTarget = (typeof usageTargets)[UsageSource][number];
export type UsageField = 'code' | 'name' | 'date' | 'status' | 'quantity' | 'amount' | 'color' | 'size' | keyof StockVariant;
export type UsageRow = { id: Id } & Partial<Record<UsageField, string>>;
export type UsagePage = PageResultModel<UsageRow> & { columns: UsageField[] };

export function queryUsage(
  source: UsageSource,
  id: Id,
  query: PageParamModel & { target: UsageTarget },
  sessionSnapshot: SessionSnapshot
): Promise<ResponseModel<UsagePage>> {
  const config = { sessionSnapshot };
  if (!usageTargets[source].some((target) => target === query.target)) throw new Error('当前档案不支持该关联来源');
  const request =
    source === 'productItem'
      ? getRequest(`/admin/product/item/${id}/usage`, query, config)
      : source === 'materialItem'
      ? getRequest(`/admin/material/item/${id}/usage`, query, config)
      : getRequest(`/admin/material/accessory/${id}/usage`, query, config);
  return request as unknown as Promise<ResponseModel<UsagePage>>;
}
