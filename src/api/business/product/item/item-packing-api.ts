import { getRequest, postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SessionSnapshot } from '/@/lib/session-response';
import type { BoxSheet, BoxPatch } from './item-packing-model';
import { techSheetApi } from './item-tech-api';

type Result = Promise<ResponseModel<BoxSheet>>;
const boxes = techSheetApi<'box'>();
export const itemPackingApi = {
  read: (itemId: Id, sessionSnapshot: SessionSnapshot) => boxes.read(itemId, 'box', sessionSnapshot),
  templates: (itemId: Id, sourceItemId: Id, sessionSnapshot: SessionSnapshot) =>
    getRequest(`/admin/product/item/${itemId}/tech/box/templates`, { sourceItemId }, { sessionSnapshot }) as unknown as Result,
  save: (itemId: Id, body: { version: number; rows: BoxPatch[] }, sessionSnapshot: SessionSnapshot) =>
    boxes.save(itemId, 'box', body, sessionSnapshot),
  approve: (itemId: Id, version: number, sessionSnapshot: SessionSnapshot) =>
    postRequest(`/admin/product/item/${itemId}/tech/box/approve`, { version }, { sessionSnapshot }) as unknown as Result,
  revoke: (itemId: Id, version: number, sessionSnapshot: SessionSnapshot) =>
    postRequest(`/admin/product/item/${itemId}/tech/box/revoke`, { version }, { sessionSnapshot }) as unknown as Result,
};
