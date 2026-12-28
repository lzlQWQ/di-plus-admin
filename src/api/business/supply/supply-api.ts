import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
export type SupplyOption = { value: string; label: string };
export type SupplyRow = {
  id: Id;
  version: number;
  status: string;
  number: string;
  history?: Record<string, string>[];
  movements?: Record<string, string>[];
  revision?: Record<string, string>[];
  [key: string]: unknown;
};
type Command = { id?: string; version?: number; values?: Record<string, string | null> };
const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;
export function supplyApi(kind: string) {
  return {
    versions: (styleId: string) => response<SupplyOption[]>(getRequest(`/admin/supply/${kind}/versions`, { styleId })),
    snapshot: (id: string, styleId: string, substitute?: string) =>
      response<Record<string, string>[]>(getRequest(`/admin/supply/${kind}/${id}/snapshot`, { styleId, substitute })),
    references: () => response<SupplyOption[]>(getRequest(`/admin/supply/${kind}/options`)),
    inventory: (params: object) => response<{ list: SupplyRow[]; total: number }>(getRequest(`/admin/supply/${kind}/inventory`, params)),
    page: (params: object) => response<{ list: SupplyRow[]; total: number }>(getRequest(`/admin/supply/${kind}/page`, params)),
    detail: (id: string) => response<SupplyRow>(getRequest(`/admin/supply/${kind}/${id}`)),
    options: (field: string, params: object = {}) => response<SupplyOption[]>(getRequest(`/admin/supply/${kind}/options/${field}`, params)),
    save: (body: Command, config?: Parameters<typeof postRequest>[2]) =>
      response<Id>(body.id ? putRequest(`/admin/supply/${kind}`, body, config) : postRequest(`/admin/supply/${kind}`, body, config)),
    transition: (op: string, body: Command) => response<string>(postRequest(`/admin/supply/${kind}/transitions/${op}`, body)),
  };
}
