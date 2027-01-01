import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Technique, TechniqueInput, TechniqueKey, TechniqueQuery, TechniqueValues } from './technique-model';

type Result<T = void> = Promise<ResponseModel<T>>;
export const techniqueApi = {
  queryPage: (query: TechniqueQuery) => getRequest('/admin/material/technique/page', query) as unknown as Result<PageResultModel<Technique>>,
  queryDetail: (id: Id) => getRequest(`/admin/material/technique/${id}`) as unknown as Result<Technique>,
  add: (input: TechniqueInput, config?: Parameters<typeof postRequest>[2]) =>
    postRequest('/admin/material/technique', input, config) as unknown as Result<Id>,
  update: (input: TechniqueValues & TechniqueKey, config?: Parameters<typeof putRequest>[2]) =>
    putRequest('/admin/material/technique', input, config) as unknown as Result,
  remove: (input: TechniqueKey) => deleteRequest('/admin/material/technique', input) as unknown as Result,
  exportExcel: (query: TechniqueQuery) => getDownload('/admin/material/technique/exports', query),
};
