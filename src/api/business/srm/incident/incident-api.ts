import { getRequest, postRequest } from '/@/lib/axios';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { RelationQuery, RelationVO, Versioned } from '/@/api/business/srm/relation/relation-model';
import type { ReviewScan } from '/@/api/business/srm/review/review-model';

type Result<T> = Promise<ResponseModel<T>>;
export const incidentApi = {
  scans: (params: RelationQuery) => getRequest('/admin/srm/review/incidents/page', params) as unknown as Result<PageResultModel<RelationVO>>,
  retry: ({ id, version }: Versioned) => postRequest('/admin/srm/review/retries', { id, version }) as unknown as Result<ReviewScan>,
  retryScan: ({ id, version }: Versioned) => postRequest('/admin/srm/review/scan-retries', { id, version }) as unknown as Result<ReviewScan>,
};
