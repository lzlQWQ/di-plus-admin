import { getDownload, getRequest, postRequest } from '/@/lib/axios';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { CandidateQuery, CandidateResult, SelectionQuery, SelectionRow } from '/@/api/business/srm/selection/selection-model';

export const selectionApi = {
  status(scene: CandidateQuery['scene']) {
    return getRequest('/admin/srm/selection/status', { scene }) as unknown as Promise<ResponseModel<boolean>>;
  },
  candidates(params: CandidateQuery) {
    if (params.scene === 'PURCHASE') {
      return postRequest('/admin/srm/selection/previews', {
        ...params,
        itemIds: params.itemIds ? params.itemIds.split(',') : [],
      }) as unknown as Promise<ResponseModel<CandidateResult>>;
    }
    return getRequest('/admin/srm/selection/candidates', params) as unknown as Promise<ResponseModel<CandidateResult>>;
  },
  queryPage(params: SelectionQuery) {
    return getRequest('/admin/srm/selection/page', params) as unknown as Promise<ResponseModel<PageResultModel<SelectionRow>>>;
  },
  exportExcel(params: SelectionQuery) {
    return getDownload('/admin/srm/selection/exports', params);
  },
};
