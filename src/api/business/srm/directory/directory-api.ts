import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type {
  DirectoryCheck,
  DirectoryInput,
  DirectoryPage,
  DirectoryPartner,
  DirectoryQuery,
  DirectoryTarget,
  DirectoryVO,
} from '/@/api/business/srm/directory/directory-model';

const BASE = '/admin/srm/directory';
type Result<T> = Promise<ResponseModel<T>>;

export const directoryApi = {
  queryList: (params?: DirectoryQuery) => getRequest(`${BASE}/list`, params) as unknown as Result<DirectoryVO[]>,
  queryPage: (params: DirectoryPage) => getRequest(`${BASE}/page`, params) as unknown as Result<PageResultModel<DirectoryVO>>,
  queryDetail: (id: Id) => getRequest(`${BASE}/${id}`) as unknown as Result<DirectoryVO>,
  create: (data: DirectoryInput, config?: Parameters<typeof postRequest>[2]) => postRequest(BASE, data, config) as unknown as Result<Id>,
  update: (data: DirectoryInput & DirectoryTarget, config?: Parameters<typeof putRequest>[2]) =>
    putRequest(BASE, data, config) as unknown as Result<void>,
  status: (data: DirectoryTarget & { enabled: boolean }) => putRequest(`${BASE}/status`, data) as unknown as Result<void>,
  partners: (id: Id) => getRequest(`${BASE}/${id}/partners`) as unknown as Result<DirectoryPartner[]>,
  precheck: (rows: DirectoryInput[]) => postRequest(`${BASE}/precheck`, { rows }) as unknown as Result<DirectoryCheck[]>,
};
