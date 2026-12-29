import { postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
export type Production = { kind: 'progress' | 'capacity'; id: string; version: number; price: string };
export const wageApi = {
  batch: (date: string, sources: Production[]) =>
    postRequest('/admin/sample/wage/batches', { date, sources }) as unknown as Promise<ResponseModel<string[]>>,
};
