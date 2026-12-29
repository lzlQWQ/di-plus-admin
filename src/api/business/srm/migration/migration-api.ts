import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Batch, MigrationQuery, Precheck } from '/@/api/business/srm/migration/migration-model';
import { getRequest, postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';

const base = '/admin/srm/migration';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const migrationApi = {
  page: (query: MigrationQuery) => response<{ list: Batch[]; total: number }>(getRequest(`${base}/page`, query)),
  detail: (id: Id) => response<Batch>(getRequest(`${base}/${id}`)),
  precheck: (body: Precheck) => response<Batch>(postRequest(`${base}/prechecks`, body)),
  retry: ({ id, version }: Batch) => response<Batch>(postRequest(`${base}/rechecks`, { id, version })),
  importBatch: ({ id, version }: Batch) => response<Batch>(postRequest(`${base}/confirmations`, { id, version })),
  resolve: ({ id, version }: Batch, lineId: Id, reason: string) =>
    response<Batch>(postRequest(`${base}/exclusions`, { id, version, lineId, reason })),
};
