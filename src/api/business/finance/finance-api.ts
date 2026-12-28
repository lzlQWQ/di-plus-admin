import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';

export type Kind = 'payableopening' | 'payableadjust' | 'payableexpense' | 'receivableopening' | 'advance' | 'receivableadjust';
export type Reference = 'partnerId' | 'currencyId' | 'accountId' | 'subjectId';
export type Action = 'approve' | 'unapprove' | 'post' | 'reverse' | 'void';
export type FinanceImport = Record<string, string>;
export interface Line {
  id?: Id;
  subjectId?: Id;
  subjectName?: string;
  amount?: string;
  reason?: string;
  rowExtensions?: Values;
}
export interface FinanceDocument {
  id?: Id;
  version?: number;
  number?: string;
  status?: string;
  date?: string | null;
  partnerType?: string;
  partnerId?: Id;
  partnerName?: string;
  currencyId?: Id;
  currencyName?: string;
  exchangeRate?: string;
  accountId?: Id;
  accountName?: string;
  receiptNo?: string;
  remark?: string;
  totalAmount?: string;
  baseAmount?: string;
  balance?: string;
  createTime?: string;
  updateTime?: string;
  approveTime?: string;
  postTime?: string;
  reverseTime?: string;
  extensions?: Values;
  lines?: Line[];
}
export interface FinanceFilter extends HeaderQuery {
  keyword?: string;
  status?: string;
  partnerType?: string;
  partnerId?: Id;
  currencyId?: Id;
  accountId?: Id;
  startDate?: string;
  endDate?: string;
  extensionFilter?: string;
}
export type Query = FinanceFilter & { pageNum: number; pageSize: number };
type Choice = { value: Id; label: string };
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export function financeApi(kind: Kind) {
  const importer: ExcelImportApi<FinanceImport> = {
    downloadTemplate: () => getDownload(`/admin/finance/${kind}/import-template`),
    async importExcel(file) {
      const form = new FormData();
      form.append('file', file);
      const { data } = await postRequest(`/admin/finance/${kind}/imports/excel`, form);
      return data as ExcelImportResultVO<FinanceImport>;
    },
    async importRows(rows) {
      const { data } = await postRequest(`/admin/finance/${kind}/imports`, { rows });
      return data as ExcelImportResultVO<FinanceImport>;
    },
  };
  return {
    page: (params: Query) => response<{ list: FinanceDocument[]; total: number }>(getRequest(`/admin/finance/${kind}/page`, params)),
    detail: (id: Id) => response<FinanceDocument>(getRequest(`/admin/finance/${kind}/${id}`)),
    history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`/admin/finance/${kind}/${id}/history`)),
    options: (field: Reference, partnerType?: string, keyword?: string, selectedId?: Id) =>
      response<Choice[]>(getRequest(`/admin/finance/${kind}/${field}/options`, { partnerType, keyword, selectedId })),
    save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
      response<Id>(body.id ? putRequest(`/admin/finance/${kind}`, body, config) : postRequest(`/admin/finance/${kind}`, body, config)),
    transition: (op: Action, { id, version }: FinanceDocument) =>
      response<Id>(postRequest(`/admin/finance/${kind}/transitions/${op}`, { id, version })),
    importer,
    columns: () => response<ExcelImportColumn<FinanceImport>[]>(getRequest(`/admin/finance/${kind}/import-columns`)),
    exportExcel: (params: Query) => getDownload(`/admin/finance/${kind}/exports`, params),
  };
}
