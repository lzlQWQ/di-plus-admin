import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Kind, Project, ProjectQuery } from '/@/api/business/project/project-model';

const data = async <T>(request: unknown) => (await (request as Promise<ResponseModel<T>>)).data;

const designApi = {
  page: (query: ProjectQuery) => data<{ list: Project[]; total: number }>(getRequest('/admin/project/design/page', query)),
  detail: (id: string) => data<Project>(getRequest(`/admin/project/design/${id}`)),
  history: (id: string) => data<{ occurTime: string; operation: string }[]>(getRequest(`/admin/project/design/${id}/history`)),
  save: (body: Partial<Project>, config?: Parameters<typeof postRequest>[2]) =>
    data<string>(body.id ? putRequest('/admin/project/design', body, config) : postRequest('/admin/project/design', body, config)),
  transition(operation: string, body: Partial<Project>) {
    switch (operation) {
      case 'allocate':
        return data<string>(putRequest('/admin/project/design/allocations', body));
      case 'submit':
        return data<string>(putRequest('/admin/project/design/submit', body));
      case 'withdraw':
        return data<string>(putRequest('/admin/project/design/withdraw', body));
      case 'approve':
        return data<string>(putRequest('/admin/project/design/approve', body));
      case 'reject':
        return data<string>(putRequest('/admin/project/design/reject', body));
      case 'revoke':
        return data<string>(putRequest('/admin/project/design/revoke', body));
      case 'item':
        return data<string>(putRequest('/admin/project/design/item', body));
      case 'transfer':
        return data<string>(putRequest('/admin/project/design/transfer', body));
      case 'reverse':
        return data<string>(putRequest('/admin/project/design/reverse', body));
      case 'cancel':
        return data<string>(putRequest('/admin/project/design/cancel', body));
      case 'finish':
        return data<string>(putRequest('/admin/project/design/finish', body));
      case 'review':
        return data<string>(putRequest('/admin/project/design/review', body));
      default:
        throw new Error('当前入口不支持该操作');
    }
  },
  exportExcel: (query: ProjectQuery) => getDownload('/admin/project/design/exports', query),
};

const bidApi = {
  page: (query: ProjectQuery) => data<{ list: Project[]; total: number }>(getRequest('/admin/project/bid/page', query)),
  detail: (id: string) => data<Project>(getRequest(`/admin/project/bid/${id}`)),
  history: (id: string) => data<{ occurTime: string; operation: string }[]>(getRequest(`/admin/project/bid/${id}/history`)),
  save: (body: Partial<Project>, config?: Parameters<typeof postRequest>[2]) =>
    data<string>(body.id ? putRequest('/admin/project/bid', body, config) : postRequest('/admin/project/bid', body, config)),
  transition(operation: string, body: Partial<Project>) {
    switch (operation) {
      case 'submit':
        return data<string>(putRequest('/admin/project/bid/submit', body));
      case 'withdraw':
        return data<string>(putRequest('/admin/project/bid/withdraw', body));
      case 'approve':
        return data<string>(putRequest('/admin/project/bid/approve', body));
      case 'special':
        return data<string>(putRequest('/admin/project/bid/special-approval', body));
      case 'contract':
        return data<string>(putRequest('/admin/project/bid/contract', body));
      case 'deposit':
        return data<string>(postRequest('/admin/project/bid/deposit-returns', body));
      case 'reverseDeposit':
        return data<string>(putRequest('/admin/project/bid/deposit-returns/reversal', body));
      case 'reject':
        return data<string>(putRequest('/admin/project/bid/reject', body));
      case 'revoke':
        return data<string>(putRequest('/admin/project/bid/revoke', body));
      case 'item':
        return data<string>(putRequest('/admin/project/bid/item', body));
      case 'transfer':
        return data<string>(putRequest('/admin/project/bid/transfer', body));
      case 'reverse':
        return data<string>(putRequest('/admin/project/bid/reverse', body));
      case 'cancel':
        return data<string>(putRequest('/admin/project/bid/cancel', body));
      case 'confirm':
        return data<string>(putRequest('/admin/project/bid/confirm', body));
      case 'award':
        return data<string>(putRequest('/admin/project/bid/award', body));
      case 'archive':
        return data<string>(putRequest('/admin/project/bid/archive', body));
      case 'unarchive':
        return data<string>(putRequest('/admin/project/bid/unarchive', body));
      default:
        throw new Error('当前入口不支持该操作');
    }
  },
  exportExcel: (query: ProjectQuery) => getDownload('/admin/project/bid/exports', query),
};

export function projectApi(kind: Kind) {
  return kind === 'design' ? designApi : bidApi;
}
