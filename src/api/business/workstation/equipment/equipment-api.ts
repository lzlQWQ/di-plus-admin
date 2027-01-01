import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Equipment, EquipmentInput, EquipmentKey, EquipmentQuery, EquipmentValues } from './equipment-model';

type Result<T = void> = Promise<ResponseModel<T>>;
export const equipmentApi = {
  queryPage: (query: EquipmentQuery) => getRequest('/admin/workstation/equipment/page', query) as unknown as Result<PageResultModel<Equipment>>,
  queryDetail: (id: Id) => getRequest(`/admin/workstation/equipment/${id}`) as unknown as Result<Equipment>,
  add: (input: EquipmentInput, config?: Parameters<typeof postRequest>[2]) =>
    postRequest('/admin/workstation/equipment', input, config) as unknown as Result<Id>,
  update: (input: EquipmentValues & EquipmentKey, config?: Parameters<typeof putRequest>[2]) =>
    putRequest('/admin/workstation/equipment', input, config) as unknown as Result,
  remove: (input: EquipmentKey) => deleteRequest('/admin/workstation/equipment', input) as unknown as Result,
  exportExcel: (query: EquipmentQuery) => getDownload('/admin/workstation/equipment/exports', query),
};
