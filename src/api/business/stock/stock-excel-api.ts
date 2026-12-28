import type { Kind } from '/@/api/business/stock/stock-api';
import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import { getDownload, getRequest, postRequest } from '/@/lib/axios';

// 模板由服务端按单据、字段和来源权限生成。导入原文始终保留字符串和前导零。
export type StockImportDTO = Record<string, string>;

export function stockExcelApi(kind: Kind) {
  const importer: ExcelImportApi<StockImportDTO> = {
    downloadTemplate: () => getDownload(`/admin/stock/${kind}/import-template`),
    async importExcel(file) {
      const form = new FormData();
      form.append('file', file);
      const result = await postRequest(`/admin/stock/${kind}/imports/excel`, form);
      return result.data as ExcelImportResultVO<StockImportDTO>;
    },
    async importRows(rows) {
      const result = await postRequest(`/admin/stock/${kind}/imports`, { rows });
      return result.data as ExcelImportResultVO<StockImportDTO>;
    },
  };
  return {
    importer,
    async columns() {
      const result = await getRequest(`/admin/stock/${kind}/import-columns`);
      return result.data as ExcelImportColumn<StockImportDTO>[];
    },
    exportExcel: (query: object) => getDownload(`/admin/stock/${kind}/exports`, { ...query, pageNum: 1, pageSize: 20 }),
  };
}
