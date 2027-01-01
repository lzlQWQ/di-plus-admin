import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { DocumentRow } from './sample-api';
import type { MaterialPreview, MaterialRefresh, ProductionSource } from './quote-production';

export type QuoteDraft = { styleVersion: number; quote: DocumentRow };
export type PriceTransfer = { quoteId: string; quoteVersion: number; skuId: string; skuVersion: number; replace: boolean };

type Result = Promise<ResponseModel<string[]>>;

export const quoteBatchApi = {
  productionMaterials: (id: string, version: number, source?: ProductionSource) =>
    getRequest(`/admin/sample/quote/${id}/production-materials`, { version, ...source }) as unknown as Promise<ResponseModel<MaterialPreview>>,
  refreshProduction: (body: MaterialRefresh) =>
    putRequest('/admin/sample/quote/production-materials', body) as unknown as Promise<ResponseModel<string>>,
  applyLabor: ({ id, version }: DocumentRow) => putRequest('/admin/sample/quote/labor-cost', { id, version }),
  reprice: ({ id, version }: DocumentRow) => postRequest('/admin/sample/quote/material-repricing', { id, version }),
  copyCrafts: ({ id, version }: DocumentRow, source: DocumentRow) =>
    postRequest('/admin/sample/quote/craft-copies', { id, version, sourceId: source.id, sourceVersion: source.version }),
  create: (entries: QuoteDraft[]) => postRequest('/admin/sample/quote/batches', { entries }) as unknown as Result,
  transfer: (entries: PriceTransfer[]) => postRequest('/admin/sample/quote/price-transfers', { entries }) as unknown as Result,
};
