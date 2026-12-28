import type { Kind } from '/@/api/business/cooperation/cooperation-api';
import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import { getDownload, getRequest, postRequest } from '/@/lib/axios';

// 模板由服务端按单据、字段和来源权限生成。导入原文始终保留字符串和前导零。
export type CooperationImportDTO = Record<string, string>;

export function cooperationExcelApi(kind: Kind) {
  const importer: ExcelImportApi<CooperationImportDTO> = {
    downloadTemplate: () => getDownload(`/admin/cooperation/${kind}/import-template`),
    async importExcel(file) {
      const form = new FormData();
      form.append('file', file);
      const result = await postRequest(`/admin/cooperation/${kind}/imports/excel`, form);
      return result.data as ExcelImportResultVO<CooperationImportDTO>;
    },
    async importRows(rows) {
      const result = await postRequest(`/admin/cooperation/${kind}/imports`, { rows });
      return result.data as ExcelImportResultVO<CooperationImportDTO>;
    },
  };
  return {
    importer,
    async columns() {
      const result = await getRequest(`/admin/cooperation/${kind}/import-columns`);
      return result.data as ExcelImportColumn<CooperationImportDTO>[];
    },
    exportExcel: (query: object) => getDownload(`/admin/cooperation/${kind}/exports`, { ...query, pageNum: 1, pageSize: 20 }),
  };
}
