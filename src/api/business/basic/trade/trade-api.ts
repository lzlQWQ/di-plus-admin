import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicTradeVO, BasicTradeInput, BasicTradeQueryDTO } from './trade-model';

/** 港口与进出口费用 */
export const basicTradeApi = {
  exportRows: (query: object) => getDownload('/admin/basic/trade/exports', query),
  queryPage: (params: PageParamModel & BasicTradeQueryDTO) =>
    getRequest('/admin/basic/trade/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicTradeVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/trade/${id}`) as unknown as Promise<ResponseModel<BasicTradeVO>>,
  queryList: (_params?: BasicTradeQueryDTO) => getRequest('/admin/basic/trade/tree') as unknown as Promise<ResponseModel<BasicTradeVO[]>>,
  queryOptions: () => getRequest('/admin/basic/trade/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicTradeInput, config?: SessionRequestConfig) => postRequest('/admin/basic/trade', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicTradeInput & Pick<BasicTradeVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/trade', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicTradeVO, 'id' | 'version'>) =>
    deleteRequest('/admin/basic/trade', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/basic/trade/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
