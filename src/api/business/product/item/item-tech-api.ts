import { getRequest, putRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SessionSnapshot } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { TechGroup, TechSheet } from './item-tech-model';
import type { Group as MeasureGroup, Sheet as MeasureSheet } from './item-measure-model';
import type { BoxPatch, BoxSheet } from './item-packing-model';

type Sheets = Record<TechGroup, TechSheet> & Record<MeasureGroup, MeasureSheet> & { box: BoxSheet };
type Changes = Omit<Sheets, 'box'> & { box: { version: number; rows: BoxPatch[] } };

// 分组共用读写路由，箱规保存只传可写列，审核与撤审仍按组独立调用。
export function techSheetApi<K extends keyof Sheets>() {
  type Result = Promise<ResponseModel<Sheets[K]>>;
  return {
    read: (itemId: Id, group: K, sessionSnapshot: SessionSnapshot) =>
      getRequest(`/admin/product/item/${itemId}/tech/${group}`, undefined, { sessionSnapshot }) as unknown as Result,
    save: (itemId: Id, group: K, body: Changes[K], sessionSnapshot: SessionSnapshot) =>
      putRequest(`/admin/product/item/${itemId}/tech/${group}`, body, { sessionSnapshot }) as unknown as Result,
  };
}

type Result = Promise<ResponseModel<TechSheet>>;
export const itemTechApi = {
  ...techSheetApi<TechGroup>(),
  approve: (itemId: Id, group: 'pack' | 'fee' | 'paper', version: number, sessionSnapshot: SessionSnapshot) =>
    (group === 'paper'
      ? postRequest(`/admin/product/item/${itemId}/tech/paper/approve`, { version }, { sessionSnapshot })
      : group === 'pack'
      ? postRequest(`/admin/product/item/${itemId}/tech/pack/approve`, { version }, { sessionSnapshot })
      : postRequest(`/admin/product/item/${itemId}/tech/fee/approve`, { version }, { sessionSnapshot })) as unknown as Result,
  revoke: (itemId: Id, group: 'pack' | 'fee' | 'paper', version: number, sessionSnapshot: SessionSnapshot) =>
    (group === 'paper'
      ? postRequest(`/admin/product/item/${itemId}/tech/paper/revoke`, { version }, { sessionSnapshot })
      : group === 'pack'
      ? postRequest(`/admin/product/item/${itemId}/tech/pack/revoke`, { version }, { sessionSnapshot })
      : postRequest(`/admin/product/item/${itemId}/tech/fee/revoke`, { version }, { sessionSnapshot })) as unknown as Result,
};
