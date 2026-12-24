/**
 * 库位档案接口
 * @author lzl
 */
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ExcelImportResultVO, ExcelImportRowDTO } from '/@/components/support/excel-import/types';
import type {
  LocationAddDTO,
  LocationImportDTO,
  LocationQueryDTO,
  LocationUpdateDTO,
  LocationVO,
  LocationFilter,
  LocationBatchDTO,
  LocationMoveDTO,
  LocationStatusDTO,
  LocationEmptyBoxDTO,
} from '/@/api/business/basic/location/location-model';

type Result<T = void> = Promise<ResponseModel<T>>;

export const locationApi = {
  queryPage: (query: LocationQueryDTO) => getRequest('/admin/basic/location/page', query) as unknown as Result<PageResultModel<LocationVO>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/location/${id}`) as unknown as Result<LocationVO>,
  create: (input: LocationAddDTO) => postRequest('/admin/basic/location', input) as unknown as Result<Id | null>,
  update: (input: LocationUpdateDTO) => putRequest('/admin/basic/location', input) as unknown as Result,
  delete: (input: LocationBatchDTO) => deleteRequest('/admin/basic/location', input) as unknown as Result,
  move: (input: LocationMoveDTO) => putRequest('/admin/basic/location/warehouse', input) as unknown as Result,
  updateStatus: (input: LocationStatusDTO) => putRequest('/admin/basic/location/status', input) as unknown as Result,
  updateEmptyBox: (input: LocationEmptyBoxDTO) => putRequest('/admin/basic/location/empty-box', input) as unknown as Result,
  exportExcel: (query: LocationFilter) => getDownload('/admin/basic/location/exports', query),
  downloadTemplate: () => getDownload('/admin/basic/location/import-template'),
  async importExcel(file: File): Promise<ExcelImportResultVO<LocationImportDTO>> {
    const data = new FormData();
    data.append('file', file);
    return (await postRequest('/admin/basic/location/imports/excel', data)).data;
  },
  async importRows(rows: ExcelImportRowDTO<LocationImportDTO>[]): Promise<ExcelImportResultVO<LocationImportDTO>> {
    return (await postRequest('/admin/basic/location/imports', { rows })).data;
  },
};
