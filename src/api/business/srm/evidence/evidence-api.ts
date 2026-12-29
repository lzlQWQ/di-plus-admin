import { getRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { EvidenceQuery, EvidenceGroup } from '/@/api/business/srm/evidence/evidence-model';

export const evidenceApi = {
  queryList: (params: EvidenceQuery) => getRequest('/admin/srm/evidence', params) as unknown as Promise<ResponseModel<EvidenceGroup[]>>,
};
