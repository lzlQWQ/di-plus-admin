import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { StockPage, StockQuery, StockRow } from '/@/api/business/stock/stock-report-api';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';

export interface FinishedSnapshot {
  id: Id;
  batch: string;
  eventMark: string;
  revision: string;
}

export interface FinishedTrace {
  id: Id;
  sourceKind?: string;
  sourceNumber?: string;
  sourceStatus?: string;
  sourceQuantity?: string;
  oldBatch?: string;
  newBatch?: string;
  eventTime?: string;
}

const response = <T>(value: unknown) => value as Promise<ResponseModel<T>>;
export const finishedLotApi = {
  skc: (params: StockQuery) => response<StockPage<StockRow>>(getRequest('/admin/stock/finished/skc', params)),
  lots: (params: StockQuery) => response<StockPage<StockRow>>(getRequest('/admin/stock/finished/skc/lots', params)),
  trace: (lotId: Id) => response<FinishedTrace[]>(getRequest('/admin/stock/finished/trace', { lotId })),
  snapshots: (ids: Id[]) =>
    response<(FinishedSnapshot & { balance: string })[]>(getRequest('/admin/stock/finished/snapshots', { ids: ids.join(',') })),
  rebatch: (lots: FinishedSnapshot[], newBatch: string) => response<Id>(putRequest('/admin/stock/finished/batches', { lots, newBatch })),
  merge: (lots: FinishedSnapshot[], targetId: Id) => response<Id>(postRequest('/admin/stock/finished/merges', { lots, targetId })),
};
