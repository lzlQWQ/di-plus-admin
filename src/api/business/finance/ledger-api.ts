import { getDownload, getRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { LedgerQuery, LedgerRow } from './ledger-model';

export const ledgerApi = {
  page: (query: LedgerQuery) => getRequest('/admin/finance/ledger/page', query) as unknown as Promise<ResponseModel<PageResultModel<LedgerRow>>>,
  exportExcel: (query: LedgerQuery) => getDownload('/admin/finance/ledger/exports', query),
};
