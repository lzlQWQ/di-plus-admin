import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { MaterialConversionVO, MaterialConversionInput, MaterialConversionQueryDTO } from './conversion-model';

/** 单位换算 */
export const materialConversionApi = {
  calculate: (params: { id: Id; quantity: string; reverse: boolean; gramWeight?: string; fabricWidth?: string }) =>
    getRequest('/admin/material/conversion/result', params) as unknown as Promise<ResponseModel<string>>,
  queryPage: (params: PageParamModel & MaterialConversionQueryDTO) =>
    getRequest('/admin/material/conversion/page', params) as unknown as Promise<ResponseModel<PageResultModel<MaterialConversionVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/material/conversion/${id}`) as unknown as Promise<ResponseModel<MaterialConversionVO>>,
  create: (data: MaterialConversionInput) => postRequest('/admin/material/conversion', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: MaterialConversionInput & Pick<MaterialConversionVO, 'id' | 'version'>) =>
    putRequest('/admin/material/conversion', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<MaterialConversionVO, 'id' | 'version'>) =>
    deleteRequest('/admin/material/conversion', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/material/conversion/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
