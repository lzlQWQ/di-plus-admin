import { postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
export type Production = { kind: 'progress' | 'capacity'; id: Id; version: number; price?: string; patternId?: Id; patternVersion?: number };
export function wageSource({ kind, id, version, price, patternId, patternVersion }: Production): Production {
  return patternId ? { kind, id, version, patternId, patternVersion } : { kind, id, version, price };
}
export const wageApi = {
  batch: (date: string, sources: Production[]) =>
    postRequest('/admin/sample/wage/batches', { date, sources }) as unknown as Promise<ResponseModel<string[]>>,
};
