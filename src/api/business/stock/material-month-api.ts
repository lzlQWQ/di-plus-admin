import type { ResponseModel } from '/@/api/base-model/response-model';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { MonthAction, MonthPage, MonthNote, Period } from '/@/api/business/stock/month-api';
import type { NoteQuery } from '/@/components/business/report-note/notes';
import type { Category, PageParams, ReportFilters, StockRow } from '/@/api/business/stock/stock-report-api';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { SelectOption } from '/@/types/select-option';

export type MaterialCategory = Exclude<Category, '成品'>;
export type MaterialMonthFilters = Pick<ReportFilters, 'keyword' | 'color' | 'spec' | 'hideZero'> & {
  category?: MaterialCategory;
  abnormalOnly?: boolean;
};
export type MaterialMonthQuery = Period & MaterialMonthFilters & PageParams & HeaderQuery & NoteQuery;
export type MaterialMonthRow = Pick<
  StockRow,
  'id' | 'warehouseId' | 'binId' | 'warehouseName' | 'itemCode' | 'itemName' | 'color' | 'spec' | 'batch' | 'binName' | 'unit' | 'opening' | 'inbound' | 'outbound' | 'closing'
> & { category?: MaterialCategory };

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const stockMaterialMonthApi = {
  saveNote: (body: MonthNote) => putRequest('/admin/stock/material-month/notes', body),
  warehouses: (keyword?: string) => response<SelectOption[]>(getRequest('/admin/stock/material-month/options/warehouseId', { keyword })),
  page: (params: MaterialMonthQuery) => response<MonthPage<MaterialMonthRow>>(getRequest('/admin/stock/material-month/page', params)),
  exportExcel: (params: MaterialMonthQuery) => getDownload('/admin/stock/material-month/exports', params),
  close: (data: MonthAction & { catchUp?: boolean }) => postRequest('/admin/stock/material-month/closures', data),
  reopen: (data: MonthAction) => postRequest('/admin/stock/material-month/reversals', data),
  lock: (data: MonthAction) => postRequest('/admin/stock/material-month/locks', data),
  unlock: (data: MonthAction) => postRequest('/admin/stock/material-month/unlocks', data),
  recalculate: (data: MonthAction) => postRequest('/admin/stock/material-month/recalculations', data),
  batchClose: (data: { rows: (MonthAction & { catchUp?: boolean })[] }) => postRequest('/admin/stock/material-month/batch-closures', data),
};
