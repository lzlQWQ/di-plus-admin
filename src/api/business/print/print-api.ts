import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Module } from '/@/components/business/design/modules';
import type { Id } from '/@/types/id';
import { getRequest } from '/@/lib/axios';
import type { PrintPreviewVO, PrintSelection } from '/@/api/business/print/print-model';

export const printApi = {
  page(module: Module, params: { page: number; size: number; keyword?: string; extensionFilter?: string }) {
    return getRequest(`/admin/pageFields/${module}/page`, params) as unknown as Promise<ResponseModel<{ rows: PrintSelection[]; total: number }>>;
  },
  preview(module: Module, ids: readonly Id[]) {
    return getRequest(`/admin/pageFields/${module}/print-preview`, { ids: ids.join(',') }) as unknown as Promise<ResponseModel<PrintPreviewVO>>;
  },
};
