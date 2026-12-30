import type { ResponseModel } from '/@/api/base-model/response-model';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { PageParams, ReportFilters, StockPage, StockRow, StockVariant } from '/@/api/business/stock/stock-report-api';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { NoteQuery, NoteValue } from '/@/components/business/report-note/notes';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';

export interface Period {
  warehouseId: Id;
  month: string;
}

export type MonthFilters = Pick<ReportFilters, 'keyword' | 'color' | 'size' | 'po' | 'hideZero' | keyof StockVariant> & { abnormalOnly?: boolean };
export type MonthQuery = Period & MonthFilters & PageParams & HeaderQuery & NoteQuery;
export type MonthNote = Period & NoteValue & { lotId: Id };
export type MonthRow = StockVariant & Pick<
  StockRow,
  'id' | 'skuId' | 'warehouseId' | 'binId' | 'warehouseName' | 'itemCode' | 'itemName' | 'po' | 'color' | 'size' | 'spec' | 'batch' | 'binName' | 'unit' | 'opening' | 'inbound' | 'outbound' | 'closing'
>;

export interface MonthPage<Row = MonthRow> extends StockPage<Row> {
  warehouseName: string;
  month: string;
  version: number;
  /** 同时满足仓库操作范围和整仓来源范围，具体动作还要检查独立权限。 */
  canOperate: boolean;
  closed?: boolean;
  locked?: boolean;
  closedTime?: string;
  closedBy?: string;
  nextMonth?: string;
  history?: { time: string; operation: string }[];
}

// 封账和反月结针对整仓。请求不能携带分页、款号、批次或表格选择。
export interface MonthAction extends Period {
  version: number;
}

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const stockMonthApi = {
  saveNote: (body: MonthNote) => putRequest('/admin/stock/month/notes', body),
  warehouses: (keyword?: string) => response<SelectOption[]>(getRequest('/admin/stock/month/options/warehouseId', { keyword })),
  page: (params: MonthQuery) => response<MonthPage>(getRequest('/admin/stock/month/page', params)),
  exportExcel: (params: MonthQuery) => getDownload('/admin/stock/month/exports', params),
  close: (data: MonthAction & { catchUp?: boolean }) => postRequest('/admin/stock/month/closures', data),
  reopen: (data: MonthAction) => postRequest('/admin/stock/month/reversals', data),
  lock: (data: MonthAction) => postRequest('/admin/stock/month/locks', data),
  unlock: (data: MonthAction) => postRequest('/admin/stock/month/unlocks', data),
  recalculate: (data: MonthAction) => postRequest('/admin/stock/month/recalculations', data),
  batchClose: (data: { rows: (MonthAction & { catchUp?: boolean })[] }) => postRequest('/admin/stock/month/batch-closures', data),
};
