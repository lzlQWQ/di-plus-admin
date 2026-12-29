import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ReviewQuery, ReviewTask, ReviewKeep, ReviewResult, ReviewScan } from '/@/api/business/srm/review/review-model';

type Result<T> = Promise<ResponseModel<T>>;

export const reviewApi = {
  queryPage: (params: ReviewQuery) => getRequest('/admin/srm/review/page', params) as unknown as Result<PageResultModel<ReviewTask>>,
  queryDetail: (id: Id) => getRequest(`/admin/srm/review/${id}`) as unknown as Result<ReviewTask>,
  keep: (data: ReviewKeep) => putRequest('/admin/srm/review/keep', data) as unknown as Result<ReviewResult[]>,
  batchKeep: (items: ReviewKeep[]) => putRequest('/admin/srm/review/batch-keep', { items }) as unknown as Result<ReviewResult[]>,
  scan: () => postRequest('/admin/srm/review/scans') as unknown as Result<ReviewScan>,
};
