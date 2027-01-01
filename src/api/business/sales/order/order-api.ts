import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import type { Action, LineAction, ProductionLink, Query, Reference, SalesClosingTransfer, SalesDelivery, SalesImport, SalesLine, SalesOrder, SalesPieceCode } from './order-model';

const base = '/admin/sales/order';
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
const importer: ExcelImportApi<SalesImport> = {
  downloadTemplate: () => getDownload(`${base}/import-template`),
  async importExcel(file) {
    const form = new FormData();
    form.append('file', file);
    const { data } = await postRequest(`${base}/imports/excel`, form);
    return data as ExcelImportResultVO<SalesImport>;
  },
  async importRows(rows) {
    const { data } = await postRequest(`${base}/imports`, { rows });
    return data as ExcelImportResultVO<SalesImport>;
  },
};

export const salesApi = {
  issueCodes: ({ id, version }: SalesOrder) => response<Id>(postRequest('/admin/sales/order/issue-codes', { id, version })),
  discardCodes: ({ id, version }: SalesOrder) => response<Id>(postRequest('/admin/sales/order/discard-codes', { id, version })),
  pieceCodes: (id: Id) => response<SalesPieceCode[]>(getRequest(`${base}/${id}/piece-codes`)),
  page: (params: Query) => response<{ list: SalesOrder[]; total: number }>(getRequest(`${base}/page`, params)),
  detail: (id: Id) => response<SalesOrder>(getRequest(`${base}/${id}`)),
  quotas: (id: Id) => response<SalesLine[]>(getRequest(`${base}/${id}/quotas`)),
  production: (id: Id) => response<ProductionLink[]>(getRequest(`${base}/${id}/production`)),
  closingTransfers: (id: Id) => response<SalesClosingTransfer[]>(getRequest(`${base}/${id}/closing-transfers`)),
  delivery: (id: Id) => response<SalesDelivery[]>(getRequest(`${base}/${id}/delivery`)),
  produce: ({ id, version }: SalesOrder) => response<Id>(postRequest(`${base}/produce`, { id, version })),
  produceStyles: ({ id, version }: SalesOrder, lineIds: Id[]) =>
    response<Id>(postRequest(`${base}/style-productions`, { id, version, lineIds })),
  adjust: ({ id, version }: SalesOrder, lineId: Id, key: 'quantity' | 'price', value: string) =>
    response<Id>(putRequest(`${base}/adjust`, { id, version, lineId, [key]: value })),
  options: (field: Reference, keyword?: string, id?: Id) =>
    response<{ id: Id; label: string; itemId?: Id; color?: string; size?: string }[]>(getRequest(`${base}/${field}/options`, { keyword, id })),
  save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
    response<Id>(body.id ? putRequest(base, body, config) : postRequest(base, body, config)),
  transition: (op: Action, { id, version }: SalesOrder) => response<Id>(postRequest(`${base}/transitions/${op}`, { id, version })),
  review: (op: LineAction, { id, version }: SalesOrder, lineIds: Id[]) =>
    response<Id>(postRequest(`${base}/${op}`, { id, version, lineIds })),
  importer,
  history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`${base}/${id}/history`)),
  columns: () => response<ExcelImportColumn<SalesImport>[]>(getRequest(`${base}/import-columns`)),
  exportExcel: (params: Query) => getDownload(`${base}/exports`, params),
};
