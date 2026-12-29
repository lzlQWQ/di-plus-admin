import { getDownload, getRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { MovementPage, MovementQuery } from '/@/api/business/stock/movement/movement-model';

export const movementApi = {
  page: (params: MovementQuery) => getRequest('/admin/stock/movement/page', params) as unknown as Promise<ResponseModel<MovementPage>>,
  exportExcel: (params: MovementQuery) => getDownload('/admin/stock/movement/exports', params),
};
