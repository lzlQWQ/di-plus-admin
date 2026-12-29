import type {SessionRequestConfig} from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { MaterialBarcode, MaterialChange } from '/@/api/business/material/item/item-model';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { MaterialTarget, MaterialItemVO, MaterialItemInput, MaterialItemQueryDTO } from './item-model';

export type AuxiliaryMode = 'NET_METRE' | 'NET_YARD' | 'YARD_FACTOR' | 'YARD_PERCENT' | 'METRE_FACTOR' | 'GRAM_PER_YARD' | 'INCH_ALLOWANCE' | 'INCH_YARD_KG';

/** 显式选取公式时只传单位、版本和试算模式，参数由服务端读取。 */
interface UnitTrial {
  id: Id;
  version: number;
  fromUnitId: Id;
  toUnitId: Id;
  quantity: string;
  rollMode?: AuxiliaryMode;
}

/** 面辅料档案 */
export const materialItemApi = {
  barcodes: (id: Id) =>
    getRequest(`/admin/material/item/${id}/barcodes`) as unknown as Promise<ResponseModel<MaterialBarcode[]>>,
  generateBarcodes: (data: MaterialTarget) => postRequest('/admin/material/item/barcodes', data),
  applyChange: (data: MaterialChange) => postRequest('/admin/material/item/changes', data),
  approveChange: (data: MaterialTarget) => putRequest('/admin/material/item/changes/approval', data),
  revokeChange: (data: MaterialTarget) => deleteRequest('/admin/material/item/changes/approval', data),
  mergeMaterial: (data: MaterialTarget & { targetId: Id; targetVersion: number; additionalSources?: MaterialTarget[] }) =>
    putRequest('/admin/material/item/merger', data),
  calculate: (params: UnitTrial) =>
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
  barcodes: (id: Id) =>
    getRequest(`/admin/material/accessory/${id}/barcodes`) as unknown as Promise<ResponseModel<MaterialBarcode[]>>,
  generateBarcodes: (data: MaterialTarget) => postRequest('/admin/material/accessory/barcodes', data),
  applyChange: (data: MaterialChange) => postRequest('/admin/material/accessory/changes', data),
  approveChange: (data: MaterialTarget) => putRequest('/admin/material/accessory/changes/approval', data),
  revokeChange: (data: MaterialTarget) => deleteRequest('/admin/material/accessory/changes/approval', data),
  mergeMaterial: (data: MaterialTarget & { targetId: Id; targetVersion: number; additionalSources?: MaterialTarget[] }) =>
    putRequest('/admin/material/accessory/merger', data),
  calculate: (params: UnitTrial) =>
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
