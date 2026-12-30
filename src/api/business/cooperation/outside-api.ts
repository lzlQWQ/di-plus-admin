import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { NoteValue, NoteQuery } from '/@/components/business/report-note/notes';
import type { Id } from '/@/types/id';
import { getDownload, getRequest, putRequest } from '/@/lib/axios';

import { pickSources } from '/@/api/business/cooperation/cooperation-api';
export type PickKind = (typeof pickSources)[number];
export type TransferKind = 'refund' | 'consume';

export interface OutsideFilters extends HeaderQuery, NoteQuery {
  kind?: PickKind;
  keyword?: string;
  factory?: string;
  warehouse?: string;
  hideZero?: boolean;
  dateStart?: string;
  dateEnd?: string;
  extensionFilter?: string;
  sourceSort?: string;
  sourceAsc?: boolean;
}
interface Page {
  pageNum: number;
  pageSize: number;
}

/** 一行对应一条已过账领料明细。单据主键只用于打开来源或转单，流水按明细主键查询。 */
export interface OutsideRow {
  note?: NoteValue;
  id: Id;
  documentId?: Id;
  kind?: PickKind;
  number?: string;
  date?: string;
  factoryName?: string;
  factoryId?: Id;
  warehouseName?: string;
  warehouseId?: Id;
  sourceNumber?: string;
  sourceId?: Id;
  materialName?: string;
  materialId?: Id;
  spec?: string;
  batch?: string;
  inboundId?: Id;
  unit?: string;
  quantity?: string;
  consumed?: string;
  returned?: string;
  lossQuantity?: string;
  balance?: string;
  reserved?: string;
  available?: string;
  extensions?: Values;
}

export interface OutsideEvent {
  id: Id;
  documentId?: Id;
  documentKind?: PickKind | TransferKind;
  eventTime?: string;
  actionName?: string;
  number?: string;
  delta?: string;
  runningBalance?: string;
  lossQuantity?: string;
}

type Result<T> = Promise<ResponseModel<{ list: T[]; total: number }>>;
export const outsideApi = {
  saveNote: (body: NoteValue & { id: Id }) => putRequest('/admin/cooperation/outside/notes', body),
  page: (params: Page & OutsideFilters) => getRequest('/admin/cooperation/outside/page', params) as unknown as Result<OutsideRow>,
  events: (params: Page & { lineId: Id }) => getRequest('/admin/cooperation/outside/events', params) as unknown as Result<OutsideEvent>,
  exportExcel: (params: Page & OutsideFilters) => getDownload('/admin/cooperation/outside/exports', params),
};
