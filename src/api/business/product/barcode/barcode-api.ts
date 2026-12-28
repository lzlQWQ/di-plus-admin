import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SkuQuery, SkuIdentity, SkuInput, SkuOption, SkuRecord, CandidateQuery } from '/@/api/business/product/sku-model';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';

type Result<T = void> = Promise<ResponseModel<T>>;

export const productBarcodeApi = {
  page: (query: SkuQuery) => getRequest('/admin/product/barcode/page', query) as unknown as Result<PageResultModel<SkuRecord>>,
  exportExcel: (query: SkuQuery) => getDownload('/admin/product/barcode/exports', query),
  detail: (id: Id) => getRequest(`/admin/product/barcode/${id}`) as unknown as Result<SkuRecord>,
  candidates: (query: CandidateQuery) => getRequest('/admin/product/barcode/candidates', query) as unknown as Result<PageResultModel<SkuOption>>,
  create: (body: SkuInput) => postRequest('/admin/product/barcode', body) as unknown as Result<Id>,
  update: (body: SkuInput & SkuIdentity) => putRequest('/admin/product/barcode', body) as unknown as Result,
  approve: (body: SkuIdentity) => putRequest('/admin/product/barcode/approval', body),
  revoke: (body: SkuIdentity) => putRequest('/admin/product/barcode/revocation', body),
  status: (body: SkuIdentity & { disabledFlag: boolean }) => putRequest('/admin/product/barcode/status', body),
};
