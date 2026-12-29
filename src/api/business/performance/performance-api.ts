import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Row, Query, Tab, Domain, Mode, Command } from './performance-model';
const result = <T>(v: unknown) => v as Promise<ResponseModel<T>>;
export interface Event {
  operation: string;
  occurTime: string;
}
export function performanceApi(domain: Domain) {
  return {
    page: (tab: Tab, query: Query) =>
      result<{ list: Row[]; total: number }>(
        tab === 'pending'
          ? getRequest('/admin/performance/account/pending', query)
          : tab === 'deleted'
          ? getRequest('/admin/performance/account/deletions', query)
          : domain === 'account'
          ? getRequest('/admin/performance/account/page', query)
          : getRequest('/admin/performance/rule/page', query)
      ),
    detail: (id: Id) =>
      result<Row>(domain === 'account' ? getRequest(`/admin/performance/account/${id}`) : getRequest(`/admin/performance/rule/${id}`)),
    history: (id: Id) =>
      result<Event[]>(
        domain === 'account' ? getRequest(`/admin/performance/account/${id}/history`) : getRequest(`/admin/performance/rule/${id}/history`)
      ),
    exportExcel: (query: Query) =>
      domain === 'account' ? getDownload('/admin/performance/account/exports', query) : getDownload('/admin/performance/rule/exports', query),
    save: (mode: Mode, body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
      result<Id>(
        mode === 'generate'
          ? postRequest('/admin/performance/account/generations', body, config)
          : mode === 'close'
          ? postRequest('/admin/performance/account/closures', body, config)
          : mode === 'update'
          ? domain === 'account'
            ? putRequest('/admin/performance/account', body, config)
            : putRequest('/admin/performance/rule', body, config)
          : domain === 'account'
          ? postRequest('/admin/performance/account', body, config)
          : postRequest('/admin/performance/rule', body, config)
      ),
    change: (action: Command, row: Row) => {
      const body = { id: row.id, version: row.version };
      return result<Id>(
        action === 'remove'
          ? putRequest('/admin/performance/account/removals', body)
          : action === 'reopen'
          ? putRequest('/admin/performance/account/reopenings', body)
          : action === 'approve'
          ? domain === 'account'
            ? putRequest('/admin/performance/account/approvals', body)
            : putRequest('/admin/performance/rule/approvals', body)
          : domain === 'account'
          ? putRequest('/admin/performance/account/withdrawals', body)
          : putRequest('/admin/performance/rule/withdrawals', body)
      );
    },
  };
}
