import { getRequest, postRequest } from '/@/lib/axios';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { Values } from '/@/components/business/design/page-design';
import type { ResponseModel } from '/@/api/base-model/response-model';

export type ReturnEntry = { id: string; lineId: string; returnDate: string; returnQuantity: string; rowExtensions?: Values };
export type ReturnBatch = { version: number; lines: { lineId: string; quantity: string; pieceCode?: string; rowExtensions?: Values }[] };
export type SamplePiece = { pieceCode: string; color: string; size: string };

const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;

export function availablePieces(sourceId: string, pageNum: number, pageSize: number, code?: string, headers?: HeaderQuery) {
  return response<{ list: SamplePiece[]; total: number }>(
    getRequest('/admin/sample/loan/pieces', {
      headerFilters: headers?.headerFilters,
      headerSort: headers?.headerSort,
      sourceId,
      pageNum,
      pageSize,
      code,
    })
  );
}

export function returnHistory(id: string, pageNum: number, pageSize: number, headers?: HeaderQuery) {
  return response<{ list: ReturnEntry[]; total: number }>(
    getRequest(`/admin/sample/loan/${id}/returns`, { pageNum, pageSize, headerFilters: headers?.headerFilters, headerSort: headers?.headerSort })
  );
}

export function recordReturn(id: string, body: ReturnBatch) {
  return response<string>(postRequest(`/admin/sample/loan/${id}/returns`, body));
}
