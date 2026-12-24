/**
 * 仓库档案接口
 * @author lzl
 */
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ExcelImportResultVO, ExcelImportRowDTO } from '/@/components/support/excel-import/types';
import type {
  WarehouseAddDTO,
  WarehouseImportDTO,
  WarehouseQueryDTO,
  WarehouseUpdateDTO,
  WarehouseVO,
  WarehouseFilter,
  WarehouseTarget,
  WarehouseMoveDTO,
  WarehouseOrderDTO,
} from '/@/api/business/basic/warehouse/warehouse-model';

type Result<T = void> = Promise<ResponseModel<T>>;

export const warehouseApi = {
  queryTree: (query: WarehouseQueryDTO) => getRequest('/admin/basic/warehouse/tree', query) as unknown as Result<WarehouseVO[]>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/warehouse/${id}`) as unknown as Result<WarehouseVO>,
  create: (input: WarehouseAddDTO) => postRequest('/admin/basic/warehouse', input) as unknown as Result<Id | null>,
  update: (input: WarehouseUpdateDTO) => putRequest('/admin/basic/warehouse', input) as unknown as Result,
  delete: (input: WarehouseTarget) => deleteRequest('/admin/basic/warehouse', input) as unknown as Result,
  move: (input: WarehouseMoveDTO) => putRequest('/admin/basic/warehouse/parent', input) as unknown as Result,
  order: (input: WarehouseOrderDTO) => putRequest('/admin/basic/warehouse/order', input) as unknown as Result,
  exportExcel: (query: WarehouseFilter) => getDownload('/admin/basic/warehouse/exports', query),
  downloadTemplate: () => getDownload('/admin/basic/warehouse/import-template'),
  async importExcel(file: File): Promise<ExcelImportResultVO<WarehouseImportDTO>> {
    const data = new FormData();
    data.append('file', file);
    return (await postRequest('/admin/basic/warehouse/imports/excel', data)).data;
  },
  async importRows(rows: ExcelImportRowDTO<WarehouseImportDTO>[]): Promise<ExcelImportResultVO<WarehouseImportDTO>> {
    return (await postRequest('/admin/basic/warehouse/imports', { rows })).data;
  },
};
