import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ContractInput, ContractQuery, ContractRow } from '/@/api/business/basic/contract/contract-model';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';

type Result<T> = Promise<ResponseModel<T>>;
type Option = { value: Id; label: string };
type Version = Pick<ContractRow, 'id' | 'version'>;
export const contractApi = {
  basicContractParty: {
    page: (query: ContractQuery) => getRequest('/admin/basic/contract-party/page', query) as unknown as Result<PageResultModel<ContractRow>>,
    detail: (id: Id) => getRequest(`/admin/basic/contract-party/${id}`) as unknown as Result<ContractRow>,
    add: (body: ContractInput) => postRequest('/admin/basic/contract-party', body) as unknown as Result<Id>,
    update: (body: ContractInput) => putRequest('/admin/basic/contract-party', body) as unknown as Result<void>,
  },
  basicContractTitle: {
    page: (query: ContractQuery) => getRequest('/admin/basic/contract-title/page', query) as unknown as Result<PageResultModel<ContractRow>>,
    detail: (id: Id) => getRequest(`/admin/basic/contract-title/${id}`) as unknown as Result<ContractRow>,
    add: (body: ContractInput) => postRequest('/admin/basic/contract-title', body) as unknown as Result<Id>,
    update: (body: ContractInput) => putRequest('/admin/basic/contract-title', body) as unknown as Result<void>,
  },
  basicAgreement: {
    page: (query: ContractQuery) => getRequest('/admin/basic/agreement/page', query) as unknown as Result<PageResultModel<ContractRow>>,
    detail: (id: Id) => getRequest(`/admin/basic/agreement/${id}`) as unknown as Result<ContractRow>,
    add: (body: ContractInput) => postRequest('/admin/basic/agreement', body) as unknown as Result<Id>,
    update: (body: ContractInput) => putRequest('/admin/basic/agreement', body) as unknown as Result<void>,
  },
  basicCapacity: {
    page: (query: ContractQuery) => getRequest('/admin/basic/capacity/page', query) as unknown as Result<PageResultModel<ContractRow>>,
    detail: (id: Id) => getRequest(`/admin/basic/capacity/${id}`) as unknown as Result<ContractRow>,
    add: (body: ContractInput) => postRequest('/admin/basic/capacity', body) as unknown as Result<Id>,
    update: (body: ContractInput) => putRequest('/admin/basic/capacity', body) as unknown as Result<void>,
  },
  parties: () => getRequest('/admin/basic/contract-party/options') as unknown as Result<Option[]>,
  titles: () => getRequest('/admin/basic/contract-title/options') as unknown as Result<Option[]>,
  share: (body: Version & { sharedIds: Id[] }) => putRequest('/admin/basic/contract-party/sharing', body) as unknown as Result<void>,
  approve: (body: Version) => putRequest('/admin/basic/agreement/approve', body) as unknown as Result<void>,
  unapprove: (body: Version) => putRequest('/admin/basic/agreement/unapprove', body) as unknown as Result<void>,
  copy: (id: Id) => getRequest(`/admin/basic/agreement/${id}/copy`) as unknown as Result<ContractInput>,
  generate: (body: ContractInput, months: number) =>
    postRequest('/admin/basic/capacity/periods', body, { params: { months } }) as unknown as Result<Id[]>,
};
