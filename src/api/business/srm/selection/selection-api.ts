import { getDownload, getRequest, postRequest } from '/@/lib/axios';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { CandidateQuery, CandidateResult, SelectionQuery, SelectionRow, SelectionEdition } from '/@/api/business/srm/selection/selection-model';
import type { Id } from '/@/types/id';

export const selectionApi = {
  status(scene: CandidateQuery['scene'] | 'BID_REMINDER') {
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
  seal(params: SelectionQuery) {
    return postRequest('/admin/srm/selection/editions', params) as unknown as Promise<ResponseModel<Id>>;
  },
  editions({ report, scene }: Pick<SelectionQuery, 'report' | 'scene'>) {
    return getRequest('/admin/srm/selection/editions', { report, scene }) as unknown as Promise<ResponseModel<SelectionEdition[]>>;
  },
  exportExcel(params: SelectionQuery) {
    return getDownload('/admin/srm/selection/exports', params);
  },
};
