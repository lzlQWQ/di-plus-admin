import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

export type Kind =
  | 'payableopening'
  | 'payableadjust'
  | 'payableexpense'
  | 'receivableopening'
  | 'advance'
  | 'prepayment'
  | 'receivableadjust'
  | 'receivablestatement'
  | 'payablestatement'
  | 'receipt'
  | 'payout';
export const expenseLinks = ['fabricPurchaseId', 'accessoryPurchaseId', 'processId', 'processInId'] as const;
export const expenseImages = ['imageFileId1', 'imageFileId2'] as const;
export type ExpenseLink = (typeof expenseLinks)[number];
export type ExpenseImage = (typeof expenseImages)[number];
export type Reference = 'partnerId' | 'currencyId' | 'accountId' | 'subjectId' | ExpenseLink;
export type Action = 'approve' | 'unapprove' | 'post' | 'reverse' | 'void' | 'settle' | 'unsettle';
export type MatchAction = 'confirm' | 'withdraw' | 'void';
export interface MatchTarget {
  sourceVersion: number;
  sourceRemaining?: string;
  targetId: Id;
  targetVersion: number;
  targetNumber: string;
  targetKind: Kind;
  remaining?: string;
}
export interface FinanceMatch extends MatchTarget {
  id: Id;
  version: number;
  sourceId: Id;
  sourceNumber: string;
  sourceKind: Kind;
  amount?: string;
  remark?: string;
  status?: 'DRAFT' | 'CONFIRMED' | 'WITHDRAWN' | 'VOID';
  createTime?: string;
  updateTime?: string;
}
export interface MatchPage {
  version: number;
  remaining?: string;
  list: FinanceMatch[];
}
export type MatchSave = Pick<FinanceMatch, 'sourceId' | 'sourceVersion' | 'targetId' | 'targetVersion' | 'amount' | 'remark'> &
  Partial<Pick<FinanceMatch, 'id' | 'version'>>;
export type FinanceImport = Record<string, string>;
export interface Origin {
  sourceType: string;
  sourceId: Id;
  sourceLabel: string;
  sourceVersion: number;
  sourceAmount?: string;
  sourceRemaining?: string;
}
export interface Line extends Partial<Origin> {
  id?: Id;
  subjectId?: Id;
  subjectName?: string;
  amount?: string;
  reason?: string;
  rowExtensions?: Values;
}
export interface FinanceDocument extends Partial<Record<ExpenseLink | ExpenseImage, Id>> {
  fabricPurchaseName?: string;
  accessoryPurchaseName?: string;
  processName?: string;
  processInName?: string;
  imageFile1?: UploadPreviewFile;
  imageFile2?: UploadPreviewFile;
  imageFileName1?: string;
  imageFileName2?: string;
  id?: Id;
  version?: number;
  number?: string;
  status?: string;
  settled?: string;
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
    uploadEvidence: (field: ExpenseImage, file: File, documentId?: Id) => {
      const form = new FormData();
      form.append('file', file);
      return response<UploadPreviewFile>(postRequest(`/admin/finance/payableexpense/${field}/uploads`, form, { params: { documentId } }));
    },
    readEvidence: async (field: ExpenseImage, fileId: Id, documentId?: Id) => {
      const result = await getRequest(`/admin/finance/payableexpense/${field}/files/${fileId}`, { documentId }, { responseType: 'blob' });
      return result.data as Blob;
    },
    downloadEvidence: (field: ExpenseImage, fileId: Id, documentId?: Id) =>
      getDownload(`/admin/finance/payableexpense/${field}/files/${fileId}`, { documentId, download: true }),
    partnerSubject: (id: Id, partnerType: string) =>
      response<Pick<Line, 'subjectId' | 'subjectName'> | null>(getRequest(`/admin/finance/${kind}/partners/${id}/subject`, { partnerType })),
    origins: (params: { partnerType: string; partnerId: Id; currencyId: Id; sourceType: string; keyword?: string }) =>
      response<Origin[]>(getRequest(`/admin/finance/${kind}/origins`, params)),
    matches: (id: Id) => response<MatchPage>(getRequest(`/admin/finance/${kind}/${id}/matches`)),
    exportMatches: (id: Id) => getDownload(`/admin/finance/${kind}/${id}/matches/exports`),
    candidates: (id: Id, keyword: string) => response<MatchTarget[]>(getRequest(`/admin/finance/${kind}/${id}/matches/candidates`, { keyword })),
    saveMatch: (body: MatchSave) =>
      response<Id>(body.id ? putRequest(`/admin/finance/${kind}/matches`, body) : postRequest(`/admin/finance/${kind}/matches`, body)),
    matchTransition: (op: MatchAction, { id, version }: FinanceMatch) =>
      response<Id>(postRequest(`/admin/finance/${kind}/matches/transitions/${op}`, { id, version })),
    page: (params: Query) => response<{ list: FinanceDocument[]; total: number }>(getRequest(`/admin/finance/${kind}/page`, params)),
    detail: (id: Id) => response<FinanceDocument>(getRequest(`/admin/finance/${kind}/${id}`)),
    history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`/admin/finance/${kind}/${id}/history`)),
    options: (field: Reference, partnerType?: string, keyword?: string, selectedId?: Id, partnerId?: Id, processId?: Id) =>
      response<Choice[]>(
        getRequest(`/admin/finance/${kind}/${field}/options`, {
          partnerType,
          keyword,
          selectedId,
          ...(partnerId ? { partnerId } : {}),
          ...(processId ? { processId } : {}),
        })
      ),
    save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
      response<Id>(body.id ? putRequest(`/admin/finance/${kind}`, body, config) : postRequest(`/admin/finance/${kind}`, body, config)),
    transition: (op: Action, { id, version }: FinanceDocument) =>
      response<Id>(postRequest(`/admin/finance/${kind}/transitions/${op}`, { id, version })),
    importer,
    columns: () => response<ExcelImportColumn<FinanceImport>[]>(getRequest(`/admin/finance/${kind}/import-columns`)),
    exportExcel: (params: Query) => getDownload(`/admin/finance/${kind}/exports`, params),
  };
}
