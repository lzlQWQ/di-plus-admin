import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Pallet, PalletInput, PalletKey, PalletQuery, PositionSummary, PalletHistory } from './pallet-model';

type Options = { warehouseId?: Id; selectedId?: Id; keyword?: string; filter?: boolean };
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;

export const palletApi = {
  queryPage: (params: PalletQuery) => response<PageResultModel<Pallet>>(getRequest('/admin/basic/pallet/page', params)),
  queryDetail: (id: Id) => response<Pallet>(getRequest(`/admin/basic/pallet/${id}`)),
  queryOptions: (field: 'warehouseId' | 'locationId', { warehouseId, selectedId, keyword, filter }: Options = {}) =>
    response<{ value: Id; label: string }[]>(getRequest('/admin/basic/pallet/options', { field, warehouseId, selectedId, keyword, filter })),
  history: (id: Id) => response<PalletHistory[]>(getRequest(`/admin/basic/pallet/${id}/history`)),
  report: (params: PalletQuery) => response<PositionSummary[]>(getRequest('/admin/basic/pallet/report', params)),
  exportExcel: (params: PalletQuery) => getDownload('/admin/basic/pallet/exports', params),
  create: (data: PalletInput) => response<Id>(postRequest('/admin/basic/pallet', data)),
  update: (data: PalletKey & PalletInput) => response<void>(putRequest('/admin/basic/pallet', data)),
  delete: (data: PalletKey) => response<void>(deleteRequest('/admin/basic/pallet', data)),
  load: (data: PalletKey & { boxCode: string; rowExtensions?: Record<string, string[]> }) =>
    response<void>(postRequest('/admin/basic/pallet/lines', data)),
  unload: (data: PalletKey & { lineId: Id }) => response<void>(deleteRequest('/admin/basic/pallet/lines', data)),
};
