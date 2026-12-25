import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicBankAccountVO, BasicBankAccountInput, BasicBankAccountQueryDTO } from './bank-account-model';

/** 银行账号档案 */
export const basicBankAccountApi = {
  exportRows: (query: object) => getDownload('/admin/basic/bank-account/exports', query),
  queryPage: (params: PageParamModel & BasicBankAccountQueryDTO) =>
    getRequest('/admin/basic/bank-account/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicBankAccountVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/bank-account/${id}`) as unknown as Promise<ResponseModel<BasicBankAccountVO>>,
  queryOptions: () => getRequest('/admin/basic/bank-account/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicBankAccountInput, config?: SessionRequestConfig) => postRequest('/admin/basic/bank-account', data, config) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicBankAccountInput & Pick<BasicBankAccountVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/bank-account', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicBankAccountVO, 'id' | 'version'>) =>
    deleteRequest('/admin/basic/bank-account', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/basic/bank-account/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
