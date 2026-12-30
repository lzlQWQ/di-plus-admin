import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Module } from '/@/components/business/design/modules';
import type { Id } from '/@/types/id';
import { getRequest } from '/@/lib/axios';
import { qualityCriterionApi } from '/@/api/business/quality/criterion/criterion-api';
import { tradeFeeApi } from '/@/api/business/finance/tradefee/tradefee-api';
import { display } from '/@/constants/business/quality/criterion/criterion-const';
import type { PrintPreviewVO, PrintSelection } from '/@/api/business/print/print-model';

export const printApi = {
  page(module: Module, params: { page: number; size: number; keyword?: string; extensionFilter?: string }) {
    // 进出口单的选单范围沿用财务列表。预览时后端按原单逐行核对权限，不缓存候选中的金额与明细。
    if (module === 'financeTradeFee') {
      const { page, size, keyword, extensionFilter } = params;
      return tradeFeeApi.page({ pageNum: page, pageSize: size, number: keyword?.trim() || undefined, extensionFilter }).then(({ list, total }) => ({
        data: {
          rows: list.map(row => ({
            id: row.id,
            code: row.number,
            label: [row.kind, row.kind === '出口发票' && row.itemized ? '分行计价' : undefined, row.status].filter(Boolean).join(' · '),
          })),
          total: Number(total),
        },
      }));
    }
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
