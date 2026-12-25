import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicCovenantVO, BasicCovenantInput, BasicCovenantQueryDTO } from './covenant-model';

/** 合同条款档案 */
export const basicCovenantApi = {
  exportRows: (query: object) => getDownload('/admin/basic/covenant/exports', query),
  queryPage: (params: PageParamModel & BasicCovenantQueryDTO) =>
    getRequest('/admin/basic/covenant/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicCovenantVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/covenant/${id}`) as unknown as Promise<ResponseModel<BasicCovenantVO>>,
  queryReference: (id: Id) =>
    getRequest(`/admin/basic/covenant/${id}/reference`) as unknown as Promise<ResponseModel<SelectOption>>,
  queryOptions: () => getRequest('/admin/basic/covenant/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicCovenantInput, config?: SessionRequestConfig) => postRequest('/admin/basic/covenant', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicCovenantInput & Pick<BasicCovenantVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/covenant', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicCovenantVO, 'id' | 'version'>) => deleteRequest('/admin/basic/covenant', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/basic/covenant/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
