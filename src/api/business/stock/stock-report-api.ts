import type { ResponseModel } from '/@/api/base-model/response-model';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import { getDownload, getRequest, putRequest } from '/@/lib/axios';
import type { NoteQuery, NoteRow, NoteValue } from '/@/components/business/report-note/notes';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';

export type ReportKind = 'tool' | 'consume' | 'finished' | 'summary' | 'report' | 'warning';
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
  /** 收发存结束日的截止时刻，精确到秒，省略时按日末。 */
  endTime?: string;
}

export interface PageParams {
  pageNum: number;
  pageSize: number;
}

export interface StockQuery extends ReportFilters, PageParams, HeaderQuery, NoteQuery {
  groupKey?: string;
}

export interface EventQuery extends PageParams, Pick<ReportFilters, 'dateStart' | 'dateEnd' | 'endTime'> {
  lotId: Id;
}

/** 只在原报表关联资料可见时返回的主档键，不能把分组键或预警规则行当作主档。 */
export interface StockLinks {
  warehouseId?: Id;
  binId?: Id;
  mpsId?: Id;
  safetyId?: Id;
}

/** 汇总行的 id 是不透明分组键，只有成品台账与批次明细的 id 可以查流水。 */
export interface StockRow extends StockVariant, StockLinks {
  id: string;
  skuId?: Id;
  warehouseName?: string;
  category?: Category;
  itemCode?: string;
  itemName?: string;
  materialBarcode?: string;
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
  /** 仅管理端工具或易耗品专账按原单授权返回的辅助文字。 */
  movementSource?: string;
  delta?: string;
  runningBalance?: string;
}

export interface ArchiveColumn {
  key: string;
  title: string;
  searchable: boolean;
  numeric: boolean;
}

export interface StockPage<Row> {
  list: (Row & NoteRow & { extensions?: Record<string, string> })[];
  total: number;
  extensionColumns?: ArchiveColumn[];
}

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export function stockReportApi(kind: ReportKind) {
  return {
    page: (params: StockQuery) => response<StockPage<StockRow>>(getRequest(`/admin/stock/${kind}/page`, params)),
    saveNote: (body: NoteValue & { lotId: Id; groupKey?: Id; additional?: (NoteValue & { lotId: Id })[] }) =>
      putRequest(`/admin/stock/${kind}/notes`, body),
    events: (params: EventQuery) => response<StockPage<StockEvent>>(getRequest(`/admin/stock/${kind}/events`, params)),
    warehouses: (keyword?: string) => response<SelectOption[]>(getRequest(`/admin/stock/${kind}/options/warehouseId`, { keyword })),
    exportExcel: (params: StockQuery | EventQuery) => getDownload(`/admin/stock/${kind}/exports`, params),
  };
}
