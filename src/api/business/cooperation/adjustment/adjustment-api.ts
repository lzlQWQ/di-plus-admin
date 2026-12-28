import type { ResponseModel } from '/@/api/base-model/response-model';
import type { AdjustmentKind, Adjustments, Application } from '/@/api/business/cooperation/adjustment/adjustment-model';
import { getRequest, postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
type Review = { id: Id; version: number; adjustmentId: Id };
export function adjustmentApi(kind: AdjustmentKind) {
  const reviews = {
    approve: (body: Review) => postRequest(`/admin/cooperation/${kind}/adjustments/approve`, body),
    reject: (body: Review) => postRequest(`/admin/cooperation/${kind}/adjustments/reject`, body),
  };
  return {
    history: (id: Id) => response<Adjustments>(getRequest(`/admin/cooperation/${kind}/${id}/adjustments`)),
    submit: (body: Application) => response<Id>(postRequest(`/admin/cooperation/${kind}/adjustments`, body)),
    review: (action: keyof typeof reviews, body: Review) => response<Id>(reviews[action](body)),
  };
}
