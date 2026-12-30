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
  | 'receivableexpense'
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
export type PayableAction = 'submit' | 'withdraw' | 'financeCheck' | 'financeUndo' | 'managerCheck' | 'managerUndo' | 'cashierCheck' | 'cashierUndo' | 'invoice' | 'invoiceCheck' | 'invoiceUndo' | 'confirmLines' | 'resetLines' | 'price' | 'group' | 'factoryBatch' | 'close' | 'purchaseRequest';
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
export interface AdvanceSource {
  id: Id;
  version: number;
  number: string;
  customerId: Id;
  customerName: string;
  totalAmount: string;
  closed: boolean;
  poolVersion: number;
  reservedAmount: string;
  remainingAmount: string;
  installmentCount: number;
  contractNo?: string | null;
}
export type ReceivableAction = 'reject' | 'financeApprove' | 'financeRevoke' | 'invoice' | 'invoiceApprove' | 'invoiceRevoke' | 'invoiceClear';
export type FinanceImport = Record<string, string>;
export interface Origin {
  sourceType: string;
  sourceId: Id;
  /** 出库、退货、外协结算按明细行占用。此键只用于查看已授权的原单资料。 */
  readonly sourceDocumentId?: Id;
  sourceLabel: string;
  sourceVersion: number;
  installmentDates?: string;
  sourceAmount?: string;
  sourceRemaining?: string;
}
export interface Line extends Partial<Origin> {
  originalAmount?: string;
  confirmTime?: string;
  id?: Id;
  subjectId?: Id;
  subjectName?: string;
  amount?: string;
  reason?: string;
  rowExtensions?: Values;
}
export interface InvoicePart {
  invoiceNo: string;
  invoiceAmount: string | null;
}
export interface FinanceDocument extends Partial<Record<ExpenseLink | ExpenseImage, Id>> {
  submitTime?: string;
  financeApproveTime?: string;
  reviewRequired?: boolean;
  managerApproveTime?: string;
  cashierApproveTime?: string;
  invoiceNo?: string;
  invoiceAmount?: string;
  invoiceSplit?: boolean;
  invoiceParts?: InvoicePart[];
  invoiceApproveTime?: string;
  dueDate?: string;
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
  advanceSalesId?: Id;
  advanceSalesName?: string;
  advanceSalesVersion?: number;
  advancePoolVersion?: number;
  advanceRemaining?: string;
  contractNo?: string;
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
  pendingOnly?: boolean;
  dueOnly?: boolean;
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
// 审批、开票和文件各自独立授权，按控制器固定路径分派，拒绝不属于当前单据的动作。
function submitReview(kind: Kind, action: PayableAction | ReceivableAction, body: Record<string, unknown>) {
  switch (kind + ':' + action) {
    case 'payableadjust:submit':
      return putRequest('/admin/finance/payableadjust/reviews/submit', body);
    case 'payableadjust:withdraw':
      return putRequest('/admin/finance/payableadjust/reviews/withdraw', body);
    case 'payableexpense:submit':
      return putRequest('/admin/finance/payableexpense/reviews/submit', body);
    case 'payableexpense:withdraw':
      return putRequest('/admin/finance/payableexpense/reviews/withdraw', body);
    case 'payableexpense:financeCheck':
      return putRequest('/admin/finance/payableexpense/reviews/financeCheck', body);
    case 'payableexpense:financeUndo':
      return putRequest('/admin/finance/payableexpense/reviews/financeUndo', body);
    case 'payablestatement:submit':
      return putRequest('/admin/finance/payablestatement/reviews/submit', body);
    case 'payablestatement:withdraw':
      return putRequest('/admin/finance/payablestatement/reviews/withdraw', body);
    case 'payablestatement:financeCheck':
      return putRequest('/admin/finance/payablestatement/reviews/financeCheck', body);
    case 'payablestatement:financeUndo':
      return putRequest('/admin/finance/payablestatement/reviews/financeUndo', body);
    case 'payablestatement:managerCheck':
      return putRequest('/admin/finance/payablestatement/reviews/managerCheck', body);
    case 'payablestatement:managerUndo':
      return putRequest('/admin/finance/payablestatement/reviews/managerUndo', body);
    case 'payablestatement:invoice':
      return putRequest('/admin/finance/payablestatement/reviews/invoice', body);
    case 'payablestatement:invoiceCheck':
      return putRequest('/admin/finance/payablestatement/reviews/invoiceCheck', body);
    case 'payablestatement:invoiceUndo':
      return putRequest('/admin/finance/payablestatement/reviews/invoiceUndo', body);
    case 'payablestatement:confirmLines':
      return putRequest('/admin/finance/payablestatement/reviews/confirmLines', body);
    case 'payablestatement:resetLines':
      return putRequest('/admin/finance/payablestatement/reviews/resetLines', body);
    case 'payablestatement:price':
      return putRequest('/admin/finance/payablestatement/reviews/price', body);
    case 'receivablestatement:group':
      return postRequest('/admin/finance/receivablestatement/reviews/group', body);
    case 'payablestatement:group':
      return postRequest('/admin/finance/payablestatement/reviews/group', body);
    case 'prepayment:submit':
      return putRequest('/admin/finance/prepayment/reviews/submit', body);
    case 'prepayment:withdraw':
      return putRequest('/admin/finance/prepayment/reviews/withdraw', body);
    case 'prepayment:financeCheck':
      return putRequest('/admin/finance/prepayment/reviews/financeCheck', body);
    case 'prepayment:financeUndo':
      return putRequest('/admin/finance/prepayment/reviews/financeUndo', body);
    case 'prepayment:managerCheck':
      return putRequest('/admin/finance/prepayment/reviews/managerCheck', body);
    case 'prepayment:managerUndo':
      return putRequest('/admin/finance/prepayment/reviews/managerUndo', body);
    case 'prepayment:cashierCheck':
      return putRequest('/admin/finance/prepayment/reviews/cashierCheck', body);
    case 'prepayment:cashierUndo':
      return putRequest('/admin/finance/prepayment/reviews/cashierUndo', body);
    case 'prepayment:invoice':
      return putRequest('/admin/finance/prepayment/reviews/invoice', body);
    case 'prepayment:invoiceCheck':
      return putRequest('/admin/finance/prepayment/reviews/invoiceCheck', body);
    case 'prepayment:invoiceUndo':
      return putRequest('/admin/finance/prepayment/reviews/invoiceUndo', body);
    case 'prepayment:factoryBatch':
      return postRequest('/admin/finance/prepayment/reviews/factoryBatch', body);
    case 'prepayment:close':
      return putRequest('/admin/finance/prepayment/reviews/close', body);
    case 'prepayment:purchaseRequest':
      return putRequest('/admin/finance/prepayment/reviews/purchaseRequest', body);
    case 'payout:submit':
      return putRequest('/admin/finance/payout/reviews/submit', body);
    case 'payout:withdraw':
      return putRequest('/admin/finance/payout/reviews/withdraw', body);
    case 'payout:financeCheck':
      return putRequest('/admin/finance/payout/reviews/financeCheck', body);
    case 'payout:financeUndo':
      return putRequest('/admin/finance/payout/reviews/financeUndo', body);
    case 'payout:cashierCheck':
      return putRequest('/admin/finance/payout/reviews/cashierCheck', body);
    case 'payout:cashierUndo':
      return putRequest('/admin/finance/payout/reviews/cashierUndo', body);
    case 'payout:invoice':
      return putRequest('/admin/finance/payout/reviews/invoice', body);
    case 'payout:invoiceCheck':
      return putRequest('/admin/finance/payout/reviews/invoiceCheck', body);
    case 'payout:invoiceUndo':
      return putRequest('/admin/finance/payout/reviews/invoiceUndo', body);
    case 'receivableexpense:reject':
      return putRequest('/admin/finance/receivableexpense/reject', body);
    case 'receivableexpense:financeApprove':
      return putRequest('/admin/finance/receivableexpense/financeApprove', body);
    case 'receivableexpense:financeRevoke':
      return putRequest('/admin/finance/receivableexpense/financeRevoke', body);
    case 'receivablestatement:reject':
      return putRequest('/admin/finance/receivablestatement/reject', body);
    case 'receivablestatement:financeApprove':
      return putRequest('/admin/finance/receivablestatement/financeApprove', body);
    case 'receivablestatement:financeRevoke':
      return putRequest('/admin/finance/receivablestatement/financeRevoke', body);
    case 'receivablestatement:invoice':
      return putRequest('/admin/finance/receivablestatement/invoice', body);
    case 'receivablestatement:invoiceApprove':
      return putRequest('/admin/finance/receivablestatement/invoiceApprove', body);
    case 'receivablestatement:invoiceRevoke':
      return putRequest('/admin/finance/receivablestatement/invoiceRevoke', body);
    case 'receivablestatement:invoiceClear':
      return putRequest('/admin/finance/receivablestatement/invoiceClear', body);
    case 'receipt:reject':
      return putRequest('/admin/finance/receipt/reject', body);
    case 'receipt:financeApprove':
      return putRequest('/admin/finance/receipt/financeApprove', body);
    case 'receipt:financeRevoke':
      return putRequest('/admin/finance/receipt/financeRevoke', body);
    case 'advance:reject':
      return putRequest('/admin/finance/advance/reject', body);
    case 'advance:financeApprove':
      return putRequest('/admin/finance/advance/financeApprove', body);
    case 'advance:financeRevoke':
      return putRequest('/admin/finance/advance/financeRevoke', body);
    case 'advance:invoice':
      return putRequest('/admin/finance/advance/invoice', body);
    case 'advance:invoiceApprove':
      return putRequest('/admin/finance/advance/invoiceApprove', body);
    case 'advance:invoiceRevoke':
      return putRequest('/admin/finance/advance/invoiceRevoke', body);
    case 'advance:invoiceClear':
      return putRequest('/admin/finance/advance/invoiceClear', body);
    default:
      throw new Error('当前单据不支持此复核操作');
  }
}

function uploadProof(kind: Kind, field: ExpenseImage, form: FormData, documentId?: Id) {
  const options = { params: { documentId } };
  if (kind === 'payableexpense') return postRequest(`/admin/finance/payableexpense/${field}/uploads`, form, options);
  switch (kind + ':' + field) {
    case 'payablestatement:imageFileId1':
      return postRequest('/admin/finance/payablestatement/imageFileId1/uploads', form, options);
    case 'payablestatement:imageFileId2':
      return postRequest('/admin/finance/payablestatement/imageFileId2/uploads', form, options);
    case 'prepayment:imageFileId1':
      return postRequest('/admin/finance/prepayment/imageFileId1/uploads', form, options);
    case 'prepayment:imageFileId2':
      return postRequest('/admin/finance/prepayment/imageFileId2/uploads', form, options);
    case 'receipt:imageFileId1':
      return postRequest('/admin/finance/receipt/imageFileId1/uploads', form, options);
    case 'receipt:imageFileId2':
      return postRequest('/admin/finance/receipt/imageFileId2/uploads', form, options);
    case 'receivableexpense:imageFileId1':
      return postRequest('/admin/finance/receivableexpense/imageFileId1/uploads', form, options);
    case 'receivableexpense:imageFileId2':
      return postRequest('/admin/finance/receivableexpense/imageFileId2/uploads', form, options);
    default:
      throw new Error('当前单据不支持此凭据');
  }
}

function readProof(kind: Kind, field: ExpenseImage, fileId: Id, documentId: Id | undefined, download: boolean) {
  const options = { responseType: 'blob' as const };
  switch (kind + ':' + field) {
    case 'payablestatement:imageFileId1':
      return download
        ? getDownload(`/admin/finance/payablestatement/imageFileId1/files/${fileId}`, { documentId, download: true })
        : getRequest(`/admin/finance/payablestatement/imageFileId1/files/${fileId}`, { documentId }, options).then((r) => r.data as Blob);
    case 'payablestatement:imageFileId2':
      return download
        ? getDownload(`/admin/finance/payablestatement/imageFileId2/files/${fileId}`, { documentId, download: true })
        : getRequest(`/admin/finance/payablestatement/imageFileId2/files/${fileId}`, { documentId }, options).then((r) => r.data as Blob);
    case 'prepayment:imageFileId1':
      return download
        ? getDownload(`/admin/finance/prepayment/imageFileId1/files/${fileId}`, { documentId, download: true })
        : getRequest(`/admin/finance/prepayment/imageFileId1/files/${fileId}`, { documentId }, options).then((r) => r.data as Blob);
    case 'prepayment:imageFileId2':
      return download
        ? getDownload(`/admin/finance/prepayment/imageFileId2/files/${fileId}`, { documentId, download: true })
        : getRequest(`/admin/finance/prepayment/imageFileId2/files/${fileId}`, { documentId }, options).then((r) => r.data as Blob);
    case 'receipt:imageFileId1':
      return download
        ? getDownload(`/admin/finance/receipt/imageFileId1/files/${fileId}`, { documentId, download: true })
        : getRequest(`/admin/finance/receipt/imageFileId1/files/${fileId}`, { documentId }, options).then((r) => r.data as Blob);
    case 'receipt:imageFileId2':
      return download
        ? getDownload(`/admin/finance/receipt/imageFileId2/files/${fileId}`, { documentId, download: true })
        : getRequest(`/admin/finance/receipt/imageFileId2/files/${fileId}`, { documentId }, options).then((r) => r.data as Blob);
    case 'receivableexpense:imageFileId1':
      return download
        ? getDownload(`/admin/finance/receivableexpense/imageFileId1/files/${fileId}`, { documentId, download: true })
        : getRequest(`/admin/finance/receivableexpense/imageFileId1/files/${fileId}`, { documentId }, options).then((r) => r.data as Blob);
    case 'receivableexpense:imageFileId2':
      return download
        ? getDownload(`/admin/finance/receivableexpense/imageFileId2/files/${fileId}`, { documentId, download: true })
        : getRequest(`/admin/finance/receivableexpense/imageFileId2/files/${fileId}`, { documentId }, options).then((r) => r.data as Blob);
    default:
      if (kind === 'payableexpense')
        return download
          ? getDownload(`/admin/finance/payableexpense/${field}/files/${fileId}`, { documentId, download: true })
          : getRequest(`/admin/finance/payableexpense/${field}/files/${fileId}`, { documentId }, options).then((r) => r.data as Blob);
      throw new Error('当前单据不支持此凭据');
  }
}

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
    reviewReceivable: (action: ReceivableAction, rows: FinanceDocument[], invoiceNo?: string, invoiceParts?: InvoicePart[]) =>
      response<{ count: number }>(submitReview(kind, action, {
        documents: rows.map(({ id, version }) => ({ id, version })),
        ...(invoiceParts ? { invoiceParts } : { invoiceNo }),
      })),
    advancePool: (keyword: string) => response<AdvanceSource[]>(getRequest('/admin/finance/advance/pool', { keyword })),
    changeAdvancePool: ({ id, version, poolVersion, closed }: AdvanceSource) => {
      const body = { id, version, poolVersion };
      return response<{ count: number }>(
        closed ? putRequest('/admin/finance/advance/reopenPool', body) : putRequest('/admin/finance/advance/closePool', body)
      );
    },
    review: (action: PayableAction, body: Record<string, unknown>) => response<Id[]>(submitReview(kind, action, body)),
    uploadEvidence: (field: ExpenseImage, file: File, documentId?: Id) => {
      const form = new FormData();
      form.append('file', file);
      return response<UploadPreviewFile>(uploadProof(kind, field, form, documentId));
    },
    readEvidence: (field: ExpenseImage, fileId: Id, documentId?: Id) => readProof(kind, field, fileId, documentId, false) as Promise<Blob>,
    downloadEvidence: (field: ExpenseImage, fileId: Id, documentId?: Id) => readProof(kind, field, fileId, documentId, true),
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
