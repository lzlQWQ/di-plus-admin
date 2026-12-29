import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { MaterialConversionVO, MaterialConversionInput, MaterialConversionQueryDTO } from './conversion-model';

/** 单据只回传已授权物料和实际数量单位。 */
export interface MeasureSource {
  materialId: Id;
  materialType: 'fabric' | 'accessory';
  unit: string;
}

/** 单位换算 */
export const materialConversionApi = {
  history: (id: Id) =>
    getRequest(`/admin/material/conversion/${id}/history`) as unknown as Promise<ResponseModel<{ occurTime: string; operation: string }[]>>,
  inboundSource: (sourceId: Id, inboundMode?: string) =>
    getRequest('/admin/material/conversion/inbound-source', { sourceId, inboundMode }) as unknown as Promise<ResponseModel<MeasureSource>>,
  issueSource: (sourceId: Id) =>
    getRequest('/admin/material/conversion/issue-source', { sourceId }) as unknown as Promise<ResponseModel<MeasureSource>>,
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
  updatePosition: (data: { id: Id; version: number; direction: 'up' | 'down' }) =>
    putRequest('/admin/material/conversion/position', data) as unknown as Promise<ResponseModel<void>>,
};
