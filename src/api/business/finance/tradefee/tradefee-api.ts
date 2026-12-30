import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { FeeQuery, FeeSource, FeeRow, FeeReview, FeePatch, Review } from './tradefee-model';

async function data<T>(request: unknown) {
  return (await (request as Promise<ResponseModel<T>>)).data;
}

const reviews = {
  submit: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/submit', body),
  withdraw: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/withdraw', body),
  approve: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/approve', body),
  unapprove: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/unapprove', body),
  confirm: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/confirm', body),
  unconfirm: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/unconfirm', body),
  reject: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/reject', body),
  finance: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/finance', body),
  unfinance: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/unfinance', body),
  refresh: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/refresh', body),
  verify: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/verify', body),
  convert: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/convert', body),
  void: (body: FeeReview) => putRequest('/admin/finance/tradefee/reviews/void', body),
};

export const tradeFeeApi = {
  upload: (file: File, documentId?: Id) => {
    const body = new FormData();
    body.append('file', file);
    return data<UploadPreviewFile>(postRequest('/admin/finance/tradefee/attachments/uploads', body, { params: { documentId } }));
  },
  preview: (fileId: Id, documentId?: Id) =>
    getRequest(`/admin/finance/tradefee/attachments/files/${fileId}`, { documentId }, { responseType: 'blob' }).then((result) => result.data as Blob),
  download: (fileId: Id, documentId?: Id) => getDownload(`/admin/finance/tradefee/attachments/files/${fileId}`, { documentId, download: true }),
  page: (params: FeeQuery) => data<{ list: FeeRow[]; total: number }>(getRequest('/admin/finance/tradefee/page', params)),
  detail: (id: Id) => data<FeeRow>(getRequest(`/admin/finance/tradefee/${id}`)),
  sources: (kind: string, keyword: string, itemized = false, sourceLineIds?: Id[]) =>
    data<FeeSource[]>(
      getRequest('/admin/finance/tradefee/sources', {
        kind,
        keyword,
        ...(itemized ? { itemized: true } : {}),
        ...(itemized && sourceLineIds?.length ? { sourceLineIds: sourceLineIds.join(',') } : {}),
      })
    ),
  history: (id: Id) => data<{ operation: string; occurTime: string }[]>(getRequest(`/admin/finance/tradefee/${id}/history`)),
  save: (body: FeePatch) => data<Id>(body.id ? putRequest('/admin/finance/tradefee', body) : postRequest('/admin/finance/tradefee', body)),
  review: (action: Review, body: FeeReview) => data<Id>(reviews[action](body)),
  exportExcel: (params: FeeQuery) => getDownload('/admin/finance/tradefee/exports', params),
};
