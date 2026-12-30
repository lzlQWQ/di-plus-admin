import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { StockPage, StockQuery, StockRow } from '/@/api/business/stock/stock-report-api';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';

export interface FinishedSnapshot {
  id: Id;
  batch: string;
  eventMark: string;
  revision: string;
}

export interface FinishedTrace {
  id: Id;
  /** 只在来源单号可见时返回，id 仍是占用或历史行键。 */
  referenceModule?: string;
  documentId?: Id;
  sourceKind?: string;
  sourceNumber?: string;
  sourceStatus?: string;
  sourceQuantity?: string;
  oldBatch?: string;
  newBatch?: string;
  eventTime?: string;
}

const response = <T>(value: unknown) => value as Promise<ResponseModel<T>>;
// 台账筛选决定参与汇总的批次。窗口表头用独立的 Spring 索引参数，避免覆盖台账同名条件。
function windowParams(params: StockQuery, view?: HeaderQuery) {
  const query: StockQuery & Record<string, unknown> = { ...params };
  view?.headerFilters?.forEach(({ field, value }, index) => {
    query[`viewFilters[${index}].field`] = field;
    query[`viewFilters[${index}].value`] = value;
  });
  if (view?.headerSort) {
    query['viewSort.field'] = view.headerSort.field;
    query['viewSort.asc'] = view.headerSort.asc;
  }
  return query;
}

export const finishedLotApi = {
  skc: (params: StockQuery, view?: HeaderQuery) => response<StockPage<StockRow>>(getRequest('/admin/stock/finished/skc', windowParams(params, view))),
  lots: (params: StockQuery, view?: HeaderQuery) => response<StockPage<StockRow>>(getRequest('/admin/stock/finished/skc/lots', windowParams(params, view))),
  trace: (lotId: Id) => response<FinishedTrace[]>(getRequest('/admin/stock/finished/trace', { lotId })),
  snapshots: (ids: Id[]) =>
    response<(FinishedSnapshot & { balance: string })[]>(getRequest('/admin/stock/finished/snapshots', { ids: ids.join(',') })),
  rebatch: (lots: FinishedSnapshot[], newBatch: string) => response<Id>(putRequest('/admin/stock/finished/batches', { lots, newBatch })),
  merge: (lots: FinishedSnapshot[], targetId: Id) => response<Id>(postRequest('/admin/stock/finished/merges', { lots, targetId })),
};
