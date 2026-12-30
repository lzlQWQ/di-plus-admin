import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { Query, Physical, Action, Operation, Source, Candidate } from './physical-model';

const base = '/admin/quality/physical';
const response = <T>(call: unknown) => call as Promise<ResponseModel<T>>;
export const physicalApi = {
  page: (query: Query) => response<PageResultModel<Physical>>(getRequest(`${base}/page`, query)),
  sources: (sourceType: Source, keyword?: string) => response<Candidate[]>(getRequest(`${base}/sources`, { sourceType, keyword })),
  detail: (id: Id) => response<Physical>(getRequest(`${base}/${id}`)),
  print: (id: Id) => response<Physical>(getRequest(`${base}/${id}/print`)),
  orderColorPrints: (rows: readonly Pick<Physical, 'id' | 'version'>[]) =>
    response<Physical[]>(getRequest(`${base}/order-color-prints`, { ids: rows.map((row) => row.id), versions: rows.map((row) => row.version) })),
  history: (id: Id) => response<{ time: string; action: string }[]>(getRequest(`${base}/${id}/history`)),
  create: (data: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(base, data, config)),
  update: (data: Record<string, unknown>, config?: Parameters<typeof putRequest>[2]) => response<Id>(putRequest(base, data, config)),
  transition: (op: Operation, data: Action) => response<Id>(putRequest(`${base}/${op}`, data)),
  exportExcel: (query: Query) => getDownload(`${base}/export`, query) as Promise<void>,
};
