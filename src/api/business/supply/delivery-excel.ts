import { getDownload, getRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import { deliveryAccess, type DeliveryKind } from './delivery-model';

export type DeliveryImport = Record<string, string>;
export function deliveryExcel(kind: DeliveryKind) {
  const { canImport } = deliveryAccess(kind);
  function requireImport() {
    if (!canImport()) throw new Error('送货导入权限已变化，请核对采购明细、物料和供应商权限');
  }
  const importer: ExcelImportApi<DeliveryImport> = {
    async downloadTemplate() {
      requireImport();
      return getDownload(`/admin/supply/${kind}/import-template`);
    },
    async importExcel(file) {
      requireImport();
      const form = new FormData();
      form.append('file', file);
      const { data } = await postRequest(`/admin/supply/${kind}/imports/excel`, form);
      return data as ExcelImportResultVO<DeliveryImport>;
    },
    async importRows(rows) {
      requireImport();
      const { data } = await postRequest(`/admin/supply/${kind}/imports`, { rows });
      return data as ExcelImportResultVO<DeliveryImport>;
    },
  };
  return {
    importer,
    async columns() {
      requireImport();
      return getRequest(`/admin/supply/${kind}/import-columns`) as unknown as Promise<ResponseModel<ExcelImportColumn<DeliveryImport>[]>>;
    },
    exportExcel: (params: object) => getDownload(`/admin/supply/${kind}/exports`, params),
  };
}
