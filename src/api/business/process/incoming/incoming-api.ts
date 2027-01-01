import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ProcessIncoming, ProcessIncomingInput, ProcessIncomingKey, ProcessIncomingQuery } from './incoming-model';

type Result<T = void> = Promise<ResponseModel<T>>;
export const processIncomingApi = {
  queryPage: (query: ProcessIncomingQuery) => getRequest('/admin/process/incoming/page', query) as unknown as Result<PageResultModel<ProcessIncoming>>,
  queryDetail: (id: Id) => getRequest(`/admin/process/incoming/${id}`) as unknown as Result<ProcessIncoming>,
  queryOptions: (keyword?: string) => getRequest('/admin/process/incoming/options', { keyword }) as unknown as Result<SelectOption[]>,
  availability: (input: ProcessIncomingKey & { enabled: boolean }) =>
    putRequest('/admin/process/incoming/availability', input) as unknown as Result,
  add: (input: ProcessIncomingInput, config?: Parameters<typeof postRequest>[2]) =>
    postRequest('/admin/process/incoming', input, config) as unknown as Result<Id>,
  update: (input: ProcessIncomingInput & ProcessIncomingKey, config?: Parameters<typeof putRequest>[2]) =>
    putRequest('/admin/process/incoming', input, config) as unknown as Result,
  remove: (input: ProcessIncomingKey) => deleteRequest('/admin/process/incoming', input) as unknown as Result,
  exportExcel: (query: ProcessIncomingQuery) => getDownload('/admin/process/incoming/exports', query),
};
