import type {SessionRequestConfig} from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { MaterialTarget, MaterialItemVO, MaterialItemInput, MaterialItemQueryDTO } from './item-model';

/** 面辅料档案 */
export const materialItemApi = {
  calculate: (params: { id: Id; version: number; fromUnitId: Id; toUnitId: Id; quantity: string }) =>
    getRequest('/admin/material/item/conversion-result', params) as unknown as Promise<ResponseModel<string>>,
  exportExcel: (params: PageParamModel & MaterialItemQueryDTO) => getDownload('/admin/material/item/exports', params),
  move: (categoryId: Id, rows: MaterialTarget[]) => putRequest('/admin/material/item/category', { categoryId, rows }),
  references: (id: Id) => getRequest(`/admin/material/item/${id}/references`) as unknown as Promise<ResponseModel<MaterialTarget[]>>,
  sync: (materialId: Id, sourceVersion: number, rows: MaterialTarget[]) =>
    putRequest('/admin/material/item/references', { materialId, sourceVersion, rows }),
  queryPage: (params: PageParamModel & MaterialItemQueryDTO) =>
    getRequest('/admin/material/item/page', params) as unknown as Promise<ResponseModel<PageResultModel<MaterialItemVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/material/item/${id}`) as unknown as Promise<ResponseModel<MaterialItemVO>>,
  create: (data: MaterialItemInput, config?:SessionRequestConfig) => postRequest('/admin/material/item', data,config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: MaterialItemInput & Pick<MaterialItemVO, 'id' | 'version'>, config?:SessionRequestConfig) =>
    putRequest('/admin/material/item', data,config) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<MaterialItemVO, 'id' | 'version'>) => deleteRequest('/admin/material/item', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/material/item/disabled', data) as unknown as Promise<ResponseModel<void>>,
};

/** 辅料档案 */
export const materialAccessoryApi = {
  calculate: (params: { id: Id; version: number; fromUnitId: Id; toUnitId: Id; quantity: string }) =>
    getRequest('/admin/material/accessory/conversion-result', params) as unknown as Promise<ResponseModel<string>>,
  exportExcel: (params: PageParamModel & MaterialItemQueryDTO) => getDownload('/admin/material/accessory/exports', params),
  move: (categoryId: Id, rows: MaterialTarget[]) => putRequest('/admin/material/accessory/category', { categoryId, rows }),
  references: (id: Id) => getRequest(`/admin/material/accessory/${id}/references`) as unknown as Promise<ResponseModel<MaterialTarget[]>>,
  sync: (materialId: Id, sourceVersion: number, rows: MaterialTarget[]) =>
    putRequest('/admin/material/accessory/references', { materialId, sourceVersion, rows }),
  queryPage: (params: PageParamModel & MaterialItemQueryDTO) =>
    getRequest('/admin/material/accessory/page', params) as unknown as Promise<ResponseModel<PageResultModel<MaterialItemVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/material/accessory/${id}`) as unknown as Promise<ResponseModel<MaterialItemVO>>,
  create: (data: MaterialItemInput, config?:SessionRequestConfig) => postRequest('/admin/material/accessory', data,config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: MaterialItemInput & Pick<MaterialItemVO, 'id' | 'version'>, config?:SessionRequestConfig) =>
    putRequest('/admin/material/accessory', data,config) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<MaterialItemVO, 'id' | 'version'>) =>
    deleteRequest('/admin/material/accessory', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/material/accessory/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
