import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import type { Action, AllocationInput, Kind, Notice, NoticeImport, NoticeOption, OptionQuery, Query, IssuePlan } from './notice-model';

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export function noticeApi(kind: Kind) {
  const importer: ExcelImportApi<NoticeImport> = {
    downloadTemplate: () => getDownload(`/admin/notice/${kind}/import-template`),
    async importExcel(file) {
      const form = new FormData();
      form.append('file', file);
      const { data } = await postRequest(`/admin/notice/${kind}/imports/excel`, form);
      return data as ExcelImportResultVO<NoticeImport>;
    },
    async importRows(rows) {
      const { data } = await postRequest(`/admin/notice/${kind}/imports`, { rows });
      return data as ExcelImportResultVO<NoticeImport>;
    },
  };
  return {
    page: (params: Query) => response<{ list: Notice[]; total: number }>(getRequest(`/admin/notice/${kind}/page`, params)),
    detail: (id: Id) => response<Notice>(getRequest(`/admin/notice/${kind}/${id}`)),
    options: (params: OptionQuery) => response<NoticeOption[]>(getRequest(`/admin/notice/${kind}/options`, params)),
    save: (body: Record<string, unknown>, config?: Parameters<typeof postRequest>[2]) =>
      response<Id>(body.id ? putRequest(`/admin/notice/${kind}`, body, config) : postRequest(`/admin/notice/${kind}`, body, config)),
    transition: (op: Action, { id, version }: Notice, allocations?: AllocationInput[], plan?: IssuePlan) =>
      response<Id>(
        postRequest(`/admin/notice/${kind}/transitions/${op}`, { ...plan, id, version, ...(op === 'allocate' && allocations ? { allocations } : {}) })
      ),
    importer,
    history: (id: Id) => response<{ occurTime: string; operation: string }[]>(getRequest(`/admin/notice/${kind}/${id}/history`)),
    columns: () => response<ExcelImportColumn<NoticeImport>[]>(getRequest(`/admin/notice/${kind}/import-columns`)),
    exportExcel: (params: Query) => getDownload(`/admin/notice/${kind}/exports`, params),
  };
}
