import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { ExcelImportApi, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import type { Action, BatchCommand, Query, Source, Operation, MpsOrder, Execution, ExecutionQuery, SuitCommand, SuitOption } from './order-model';

const base = '/admin/mps/order';
export type MpsImport = Record<'productionNo' | 'date' | 'dueDate' | 'remark' | 'lines' | 'steps' | 'extensions', string>;
export const mpsImportApi: ExcelImportApi<MpsImport> = {
  downloadTemplate: () => getDownload(`${base}/import-template`),
  async importExcel(file) {
    const form = new FormData();
    form.append('file', file);
    const result = await postRequest(`${base}/imports/excel`, form);
    return result.data as ExcelImportResultVO<MpsImport>;
  },
  async importRows(rows) {
    const result = await postRequest(`${base}/imports`, { rows });
    return result.data as ExcelImportResultVO<MpsImport>;
  },
};
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const mpsApi = {
  page: (params: Query) => response<{ list: MpsOrder[]; total: number; reverseOrderEnabled?: boolean }>(getRequest(`${base}/page`, params)),
  detail: (id: Id) => response<MpsOrder>(getRequest(`${base}/${id}`)),
  executions: (params: ExecutionQuery) => response<Execution[]>(getRequest(`${base}/executions`, params)),
  sources: (keyword?: string, id?: Id) => response<Source[]>(getRequest(`${base}/options`, { keyword, id })),
  source: (id: Id, excludeId?: Id) => response<Source>(getRequest(`${base}/sources/${id}`, { excludeId })),
  suitCandidates: (productionId: Id) => response<SuitOption[]>(getRequest(`${base}/suit/candidates`, { productionId })),
  splitSuit: (body: SuitCommand) => response<Id[]>(postRequest(`${base}/suit`, body)),
  createBatch: (body: BatchCommand) => response<Id[]>(postRequest(`${base}/batches`, body)),
  reverseOrder: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
    response<Id>(postRequest('/admin/order/production-order/mps', body, config)),
  operations: (keyword?: string) => response<Operation[]>(getRequest(`${base}/operations`, { keyword })),
  save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
    response<Id>(body.id ? putRequest(base, body, config) : postRequest(base, body, config)),
  transition: (op: Action, { id, version }: MpsOrder) => response<Id>(postRequest(`${base}/transitions/${op}`, { id, version })),
  history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`${base}/${id}/history`)),
  exportExcel: (params: Query) => getDownload(`${base}/exports`, params),
};
