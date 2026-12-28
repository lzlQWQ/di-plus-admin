import { getRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';

export type ReturnEntry = { id: string; lineId: string; returnDate: string; returnQuantity: string };
export type ReturnBatch = { version: number; lines: { lineId: string; quantity: string; pieceCode?: string }[] };
export type SamplePiece = { pieceCode: string; color: string; size: string };

const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;

export function availablePieces(sourceId: string, pageNum: number, pageSize: number, code?: string) {
  return response<{ list: SamplePiece[]; total: number }>(getRequest('/admin/sample/loan/pieces', { sourceId, pageNum, pageSize, code }));
}

export function returnHistory(id: string, pageNum: number, pageSize: number) {
  return response<{ list: ReturnEntry[]; total: number }>(getRequest(`/admin/sample/loan/${id}/returns`, { pageNum, pageSize }));
}

export function recordReturn(id: string, body: ReturnBatch) {
  return response<string>(postRequest(`/admin/sample/loan/${id}/returns`, body));
}
