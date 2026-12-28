import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import { getRequest } from '/@/lib/axios';

export interface ProcessingLine {
  id: Id;
  lineType: 'BOM' | 'OUTPUT';
  materialId?: Id;
  materialName?: string;
  accessoryFlag?: boolean;
  spec?: string;
  quantity?: string;
  price?: string;
  reservedQty?: string;
  issuedQty?: string;
  returnedQty?: string;
  receivedQty?: string;
  purchasedQty?: string;
  availablePurchaseQty?: string;
}

export type Progress = { id: Id; number?: string; status?: string; lines?: ProcessingLine[] };

export function processingProgress(id: Id) {
  return getRequest(`/admin/cooperation/material/${id}/progress`) as unknown as Promise<ResponseModel<Progress>>;
}
