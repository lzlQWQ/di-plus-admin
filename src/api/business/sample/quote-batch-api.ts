import { postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { DocumentRow } from './sample-api';

export type QuoteDraft = { styleVersion: number; quote: DocumentRow };
export type PriceTransfer = { quoteId: string; quoteVersion: number; skuId: string; skuVersion: number; replace: boolean };

type Result = Promise<ResponseModel<string[]>>;

export const quoteBatchApi = {
  applyLabor: ({ id, version }: DocumentRow) => putRequest('/admin/sample/quote/labor-cost', { id, version }),
  reprice: ({ id, version }: DocumentRow) => postRequest('/admin/sample/quote/material-repricing', { id, version }),
  copyCrafts: ({ id, version }: DocumentRow, source: DocumentRow) =>
    postRequest('/admin/sample/quote/craft-copies', { id, version, sourceId: source.id, sourceVersion: source.version }),
  create: (entries: QuoteDraft[]) => postRequest('/admin/sample/quote/batches', { entries }) as unknown as Result,
  transfer: (entries: PriceTransfer[]) => postRequest('/admin/sample/quote/price-transfers', { entries }) as unknown as Result,
};
