import type { Id } from '/@/types/id';
import type { DocumentRow, Option } from '/@/api/business/stock/stock-api';
import type { ExcelImportApi, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import { getDownload, getRequest, postRequest } from '/@/lib/axios';

export type Selection = { warehouseId: Id; keyword?: string; goods?: string; bin?: string; color?: string; po?: string };
export type CountEntry = { number: string; version: string; rowKey: string; lot: string; quantity: string };

export const countApi = {
  async collect(query: Selection) {
    return (await getRequest('/admin/stock/count/collection', query)).data as Option[];
  },
  async scan(warehouseId: Id, code: string, frame: boolean) {
    const query = { warehouseId, code };
    const response = frame ? await getRequest('/admin/stock/count/frame-scan', query) : await getRequest('/admin/stock/count/scan', query);
    return response.data as Option[];
  },
  async print(id: Id) {
    return (await getRequest(`/admin/stock/count/${id}/print`)).data as DocumentRow;
  },
  workbook(id: Id): ExcelImportApi<CountEntry> {
    return {
      downloadTemplate: () => getDownload(`/admin/stock/count/${id}/workbook/import-template`),
      async importExcel(file) {
        const data = new FormData();
        data.append('file', file);
        return (await postRequest(`/admin/stock/count/${id}/workbook/imports/excel`, data)).data as ExcelImportResultVO<CountEntry>;
      },
      async importRows(rows) {
        return (await postRequest(`/admin/stock/count/${id}/workbook/imports`, { rows })).data as ExcelImportResultVO<CountEntry>;
      },
    };
  },
};
