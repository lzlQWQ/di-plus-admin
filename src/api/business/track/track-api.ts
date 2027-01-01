import { getDownload, getRequest, putRequest } from '/@/lib/axios';
import type { NoteValue } from '/@/components/business/report-note/notes';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { TrackQuery, TrackRow } from './track-model';

export const trackApi = {
  saveNote: (body: NoteValue & { id: Id; orderId: Id }) => putRequest('/admin/order/track/notes', body),
  page: (params: TrackQuery) => getRequest('/admin/order/track/page', params) as unknown as Promise<ResponseModel<PageResultModel<TrackRow>>>,
  // 仅手动打开核对页签时申请自制整件入库原行，普通详情和导出保持原参数。
  detail: (id: Id, milestoneName?: string, selfReceipts = false) =>
    getRequest(`/admin/order/track/${id}`, selfReceipts
      ? { ...(milestoneName ? { milestoneName } : {}), selfReceipts: true }
      : milestoneName ? { milestoneName } : undefined) as unknown as Promise<ResponseModel<TrackRow>>,
  exportExcel: (params: TrackQuery) => getDownload('/admin/order/track/exports', params),
};
