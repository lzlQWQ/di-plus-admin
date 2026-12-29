import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Module } from '/@/components/business/design/modules';
import type { Id } from '/@/types/id';
import { getRequest } from '/@/lib/axios';
import { qualityCriterionApi } from '/@/api/business/quality/criterion/criterion-api';
import { display } from '/@/constants/business/quality/criterion/criterion-const';
import type { PrintPreviewVO, PrintSelection } from '/@/api/business/print/print-model';

export const printApi = {
  page(module: Module, params: { page: number; size: number; keyword?: string; extensionFilter?: string }) {
    // 检验项目由业务接口独立投影，只保留选单需要的可见名称与类型。
    if (module === 'qualityCriterion') {
      const { page, size, ...filter } = params;
      return qualityCriterionApi.page({ pageNum: page, pageSize: size, ...filter }).then((result) => ({
        ...result,
        data: {
          rows: result.data.list.map((row) => ({
            id: row.id,
            code: row.kind ? display(row, 'kind') : undefined,
            label: [row.parentName, row.name, row.nameEn].filter(Boolean).join(' · '),
          })),
          total: Number(result.data.total),
        },
      }));
    }
    return getRequest(`/admin/pageFields/${module}/page`, params) as unknown as Promise<ResponseModel<{ rows: PrintSelection[]; total: number }>>;
  },
  preview(module: Module, ids: readonly Id[]) {
    return getRequest(`/admin/pageFields/${module}/print-preview`, { ids: ids.join(',') }) as unknown as Promise<ResponseModel<PrintPreviewVO>>;
  },
};
