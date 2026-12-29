import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicFreightVO, BasicFreightInput, BasicFreightQueryDTO, BasicFreightMatch } from './freight-model';

/** 分段运价 */
export const basicFreightApi = {
  suppliers: () => getRequest('/admin/basic/freight/suppliers/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  approve: (data: Pick<BasicFreightVO, 'id' | 'version'>) => putRequest('/admin/basic/freight/approval', data),
  revoke: (data: Pick<BasicFreightVO, 'id' | 'version'>) => putRequest('/admin/basic/freight/revocation', data),
  history: (id: Id) => getRequest(`/admin/basic/freight/${id}/history`) as unknown as Promise<ResponseModel<BasicFreightVO[]>>,
  match: (params: BasicFreightMatch) => getRequest('/admin/basic/freight/matches', params) as unknown as Promise<ResponseModel<BasicFreightVO>>,
  exportRows: (query: object) => getDownload('/admin/basic/freight/exports', query),
  queryPage: (params: PageParamModel & BasicFreightQueryDTO) =>
    getRequest('/admin/basic/freight/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicFreightVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/freight/${id}`) as unknown as Promise<ResponseModel<BasicFreightVO>>,
  queryOptions: () => getRequest('/admin/basic/freight/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicFreightInput, config?: SessionRequestConfig) => postRequest('/admin/basic/freight', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicFreightInput & Pick<BasicFreightVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/freight', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicFreightVO, 'id' | 'version'>) =>
    deleteRequest('/admin/basic/freight', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/basic/freight/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
