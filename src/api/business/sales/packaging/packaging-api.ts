import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Packaging, PackagingQuery } from '/@/api/business/sales/packaging/packaging-model';

const base = '/admin/sales/packaging';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;

export const packagingApi = {
  tree: () => response<Packaging[]>(getRequest(`${base}/tree`)),
  snapshots: (id: Id) => response<Packaging[]>(getRequest(`${base}/${id}/snapshots`)),
  page: (params: PackagingQuery) => response<{ list: Packaging[]; total: number }>(getRequest(`${base}/page`, params)),
  detail: (id: Id) => response<Packaging>(getRequest(`${base}/${id}`)),
  quote: (id: Id, packedQty?: string | null) => response<Packaging[]>(getRequest(`${base}/orders/${id}`, { packedQty })),
  save: (body: Record<string, unknown>) => response<Id>(body.id ? putRequest(base, body) : postRequest(base, body)),
  copy: ({ id, version }: Packaging, name: string, customerId?: Id, target?: Packaging) =>
    response<Id>(postRequest(`${base}/copies`, { id, version, name, customerId, targetId: target?.id, targetVersion: target?.version })),
  status: ({ id, version }: Packaging, disabledFlag: boolean) => response<Id>(putRequest(`${base}/status`, { id, version, disabledFlag })),
  remove: ({ id, version }: Packaging) => response<Id>(deleteRequest(base, { id, version })),
};
