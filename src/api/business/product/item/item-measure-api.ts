import { getDownload, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { SessionSnapshot } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { ExcelImportApi, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import type { Group, Sheet } from './item-measure-model';
import { techSheetApi } from './item-tech-api';

type Result = Promise<ResponseModel<Sheet>>;
export const measureApi = {
  ...techSheetApi<Group>(),
  approve: (itemId: Id, group: Exclude<Group, 'fitting'>, version: number, sessionSnapshot: SessionSnapshot) =>
    (group === 'customer'
      ? postRequest(`/admin/product/item/${itemId}/tech/customer/approve`, { version }, { sessionSnapshot })
      : group === 'grade'
        ? postRequest(`/admin/product/item/${itemId}/tech/grade/approve`, { version }, { sessionSnapshot })
        : postRequest(`/admin/product/item/${itemId}/tech/fill/approve`, { version }, { sessionSnapshot })) as unknown as Result,
  revoke: (itemId: Id, group: Exclude<Group, 'fitting'>, version: number, sessionSnapshot: SessionSnapshot) =>
    (group === 'customer'
      ? postRequest(`/admin/product/item/${itemId}/tech/customer/revoke`, { version }, { sessionSnapshot })
      : group === 'grade'
        ? postRequest(`/admin/product/item/${itemId}/tech/grade/revoke`, { version }, { sessionSnapshot })
        : postRequest(`/admin/product/item/${itemId}/tech/fill/revoke`, { version }, { sessionSnapshot })) as unknown as Result,
};
type ExcelLine = Record<string, string>;
type ImportResult = Promise<ResponseModel<ExcelImportResultVO<ExcelLine>>>;

export function measureExcel(
  itemId: Id,
  group: Group,
  version: number,
  sessionSnapshot: SessionSnapshot
): ExcelImportApi<ExcelLine> & { exportGroup: () => Promise<unknown> } {
  const importConfig = { sessionSnapshot, params: { version } };
  return {
    downloadTemplate: () => getDownload(`/admin/product/item/${itemId}/tech/${group}/import-template`, undefined, { sessionSnapshot }),
    exportGroup: () => getDownload(`/admin/product/item/${itemId}/tech/${group}/exports`, undefined, { sessionSnapshot }),
    async importExcel(file) {
      const body = new FormData();
      body.append('file', file);
      const response = await (postRequest(`/admin/product/item/${itemId}/tech/${group}/imports/excel`, body, importConfig) as unknown as ImportResult);
      return response.data;
    },
    async importRows(rows) {
      const response = await (postRequest(`/admin/product/item/${itemId}/tech/${group}/imports`, { rows }, importConfig) as unknown as ImportResult);
      return response.data;
    },
  };
}
