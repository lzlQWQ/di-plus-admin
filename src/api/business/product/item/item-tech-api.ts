import { getRequest, putRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SessionSnapshot } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { TechGroup, TechSheet } from './item-tech-model';

type Result = Promise<ResponseModel<TechSheet>>;
export const itemTechApi = {
  read: (itemId: Id, group: TechGroup, sessionSnapshot: SessionSnapshot) =>
    getRequest(`/admin/product/item/${itemId}/tech/${group}`, undefined, { sessionSnapshot }) as unknown as Result,
  save: (itemId: Id, group: TechGroup, body: TechSheet, sessionSnapshot: SessionSnapshot) =>
    putRequest(`/admin/product/item/${itemId}/tech/${group}`, body, { sessionSnapshot }) as unknown as Result,
  approve: (itemId: Id, group: 'pack' | 'fee', version: number, sessionSnapshot: SessionSnapshot) =>
    (group === 'pack'
      ? postRequest(`/admin/product/item/${itemId}/tech/pack/approve`, { version }, { sessionSnapshot })
      : postRequest(`/admin/product/item/${itemId}/tech/fee/approve`, { version }, { sessionSnapshot })) as unknown as Result,
  revoke: (itemId: Id, group: 'pack' | 'fee', version: number, sessionSnapshot: SessionSnapshot) =>
    (group === 'pack'
      ? postRequest(`/admin/product/item/${itemId}/tech/pack/revoke`, { version }, { sessionSnapshot })
      : postRequest(`/admin/product/item/${itemId}/tech/fee/revoke`, { version }, { sessionSnapshot })) as unknown as Result,
};
