import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { BasicCurrencyVO, BasicCurrencyInput, BasicCurrencyQueryDTO } from './currency-model';

/** 币种档案 */
export interface MonthResult {
  sourceId?: Id;
  code: string;
  beginDate: string;
  endDate: string;
  ready: boolean;
  message: string;
}
export const basicCurrencyApi = {
  effectiveRates: () => getRequest('/admin/basic/currency/effective-rates') as unknown as Promise<ResponseModel<BasicCurrencyVO[]>>,
  standards: () => getRequest('/admin/basic/currency/standards') as unknown as Promise<ResponseModel<SelectOption[]>>,
  defaultCurrency: () => getRequest('/admin/basic/currency/default') as unknown as Promise<ResponseModel<BasicCurrencyVO | null>>,
  copyMonth: (sources: Pick<BasicCurrencyVO, 'id' | 'version'>[], preview: boolean) =>
    postRequest('/admin/basic/currency/month', sources, { params: { preview } }) as unknown as Promise<ResponseModel<MonthResult[]>>,
  exportRows: (query: object) => getDownload('/admin/basic/currency/exports', query),
  queryPage: (params: PageParamModel & BasicCurrencyQueryDTO) =>
    getRequest('/admin/basic/currency/page', params) as unknown as Promise<ResponseModel<PageResultModel<BasicCurrencyVO>>>,
  queryDetail: (id: Id) => getRequest(`/admin/basic/currency/${id}`) as unknown as Promise<ResponseModel<BasicCurrencyVO>>,
  queryOptions: () => getRequest('/admin/basic/currency/options') as unknown as Promise<ResponseModel<SelectOption[]>>,
  create: (data: BasicCurrencyInput) => postRequest('/admin/basic/currency', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: BasicCurrencyInput & Pick<BasicCurrencyVO, 'id' | 'version'>) =>
    putRequest('/admin/basic/currency', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<BasicCurrencyVO, 'id' | 'version'>) => deleteRequest('/admin/basic/currency', data) as unknown as Promise<ResponseModel<void>>,
};
