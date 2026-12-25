import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicTransportVO, BasicTransportInput, BasicTransportQueryDTO } from './transport-model';

/** 运输方式档案 */
export const basicTransportApi = {
  exportRows: (query: object) => getDownload('/admin/basic/transport/exports', query),
  queryPage: (params: PageParamModel & BasicTransportQueryDTO) =>
    getRequest('/admin/basic/transport/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicTransportVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/transport/${id}`) as unknown as Promise<ResponseModel<BasicTransportVO>>,
  queryOptions: () => getRequest('/admin/basic/transport/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicTransportInput, config?: SessionRequestConfig) => postRequest('/admin/basic/transport', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicTransportInput & Pick<BasicTransportVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/transport', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicTransportVO, 'id' | 'version'>) =>
    deleteRequest('/admin/basic/transport', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/basic/transport/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
