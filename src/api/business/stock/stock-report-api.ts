import type { ResponseModel } from '/@/api/base-model/response-model';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import { getDownload, getRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';

export type ReportKind = 'finished' | 'summary' | 'report' | 'warning';
export type Category = '成品' | '面料' | '辅料';
export type WarningStatus = '低于下限' | '高于上限' | '正常';

export interface StockVariant {
  brandName?: string;
  subItemCode?: string;
  subItemName?: string;
}

export interface ReportFilters extends StockVariant {
  keyword?: string;
  warehouseId?: Id;
  category?: Category;
  color?: string;
  size?: string;
  spec?: string;
  po?: string;
  hideZero?: boolean;
  warningStatus?: WarningStatus | '全部';
  dateStart?: string;
  dateEnd?: string;
}

export interface PageParams {
  pageNum: number;
  pageSize: number;
}

export interface StockQuery extends ReportFilters, PageParams, HeaderQuery {
  groupKey?: string;
}

export interface EventQuery extends PageParams, Pick<ReportFilters, 'dateStart' | 'dateEnd'> {
  lotId: Id;
}

/** 汇总行的 id 是不透明分组键，只有成品台账与批次明细的 id 可以查流水。 */
export interface StockRow extends StockVariant {
  id: string;
  skuId?: Id;
  warehouseName?: string;
  category?: Category;
  itemCode?: string;
  itemName?: string;
  unit?: string;
  mpsNo?: string;
  po?: string;
  color?: string;
  size?: string;
  spec?: string;
  binName?: string;
  batch?: string;
  lastInboundTime?: string;
  lastOutboundTime?: string;
  ageDays?: string;
  balance?: string;
  reserved?: string;
  available?: string;
  opening?: string;
  inbound?: string;
  outbound?: string;
  closing?: string;
  lowerQuantity?: string;
  upperQuantity?: string;
  warningStatus?: WarningStatus;
}

export interface StockEvent {
  id: Id;
  eventTime?: string;
  actionName?: string;
  delta?: string;
  runningBalance?: string;
}

export interface StockPage<Row> {
  list: Row[];
  total: number;
}

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export function stockReportApi(kind: ReportKind) {
  return {
    page: (params: StockQuery) => response<StockPage<StockRow>>(getRequest(`/admin/stock/${kind}/page`, params)),
    events: (params: EventQuery) => response<StockPage<StockEvent>>(getRequest(`/admin/stock/${kind}/events`, params)),
    warehouses: (keyword?: string) => response<SelectOption[]>(getRequest(`/admin/stock/${kind}/options/warehouseId`, { keyword })),
    exportExcel: (params: StockQuery | EventQuery) => getDownload(`/admin/stock/${kind}/exports`, params),
  };
}
