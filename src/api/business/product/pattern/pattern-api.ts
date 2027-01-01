import { getDownload, getRequest, putRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Id } from '/@/types/id';
import type { PatternResource, PatternVO, PatternQuery, Command, CommandInput, NodeInput, CopyIeInput } from './pattern-model';
import type { SizeRatioDetail, SizeRatioInput, RatioVersions, RatioImport } from './pattern-model';
import type { ExcelImportRowDTO, ExcelImportResultVO } from '/@/components/support/excel-import/types';

const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
// 仅版单可复制已有工时，工艺库仍使用原有独立入口。
export const copyPatternIe = (input: CopyIeInput) => response<Id>(postRequest('/admin/product/pattern/ie-copies', input));

const pattern = {
  approveNode: (input: NodeInput) => response<Id>(putRequest('/admin/product/pattern/approveNode', input)),
  unapproveNode: (input: NodeInput) => response<Id>(putRequest('/admin/product/pattern/unapproveNode', input)),
  page: (query: PatternQuery) => response<PageResultModel<PatternVO>>(getRequest('/admin/product/pattern/page', query)),
  detail: (id: Id) => response<PatternVO>(getRequest(`/admin/product/pattern/${id}`)),
  history: (id: Id) => response<{ time: string; action: string }[]>(getRequest(`/admin/product/pattern/${id}/history`)),
  exportExcel: (query: PatternQuery) => getDownload('/admin/product/pattern/exports', query) as Promise<void>,
  create: (value: object, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest('/admin/product/pattern', value, config)),
  update: (value: object, config?: Parameters<typeof putRequest>[2]) => response<Id>(putRequest('/admin/product/pattern', value, config)),
  command: (key: Command, value: CommandInput) => {
    switch (key) {
      case 'copy':
        return response<Id>(postRequest('/admin/product/pattern/copies', value));
      case 'approve':
        return response<Id>(putRequest('/admin/product/pattern/approve', value));
      case 'unapprove':
        return response<Id>(putRequest('/admin/product/pattern/unapprove', value));
      case 'approveIe':
        return response<Id>(putRequest('/admin/product/pattern/approveIe', value));
      case 'unapproveIe':
        return response<Id>(putRequest('/admin/product/pattern/unapproveIe', value));
      case 'applyBank':
        return response<Id>(putRequest('/admin/product/pattern/applyBank', value));
      default:
        throw new Error('当前入口不支持该操作');
    }
  },
};
const bank = {
  approveNode: (input: NodeInput) => response<Id>(putRequest('/admin/product/craft-bank/approveNode', input)),
  unapproveNode: (input: NodeInput) => response<Id>(putRequest('/admin/product/craft-bank/unapproveNode', input)),
  page: (query: PatternQuery) => response<PageResultModel<PatternVO>>(getRequest('/admin/product/craft-bank/page', query)),
  detail: (id: Id) => response<PatternVO>(getRequest(`/admin/product/craft-bank/${id}`)),
  history: (id: Id) => response<{ time: string; action: string }[]>(getRequest(`/admin/product/craft-bank/${id}/history`)),
  exportExcel: (query: PatternQuery) => getDownload('/admin/product/craft-bank/exports', query) as Promise<void>,
  create: (value: object, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest('/admin/product/craft-bank', value, config)),
  update: (value: object, config?: Parameters<typeof putRequest>[2]) => response<Id>(putRequest('/admin/product/craft-bank', value, config)),
  command: (key: Command, value: CommandInput) => {
    switch (key) {
      case 'copy':
        return response<Id>(postRequest('/admin/product/craft-bank/copies', value));
      case 'approve':
        return response<Id>(putRequest('/admin/product/craft-bank/approve', value));
      case 'unapprove':
        return response<Id>(putRequest('/admin/product/craft-bank/unapprove', value));
      default:
        throw new Error('当前入口不支持该操作');
    }
  },
};
export function patternApi(resource: PatternResource) {
  return resource === 'productPattern' ? pattern : bank;
}

// 上传和修正使用打开时同一份并发条件，不在提交前偷偷更新版本。
const ratioQuery = ({ version, itemVersion }: RatioVersions) => ({ params: { version, itemVersion } });
export const patternRatios = {
  detail: (id: Id) => response<SizeRatioDetail>(getRequest(`/admin/product/pattern/${id}/size-ratios`)),
  save: (id: Id, input: SizeRatioInput) => response<Id>(putRequest(`/admin/product/pattern/${id}/size-ratios`, input)),
  template: (id: Id, { version, itemVersion }: RatioVersions) =>
    getDownload(`/admin/product/pattern/${id}/size-ratios/import-template`, { version, itemVersion }) as Promise<void>,
  upload: (id: Id, versions: RatioVersions, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return response<ExcelImportResultVO<RatioImport>>(
      postRequest(`/admin/product/pattern/${id}/size-ratios/imports/excel`, form, ratioQuery(versions))
    );
  },
  correct: (id: Id, versions: RatioVersions, rows: ExcelImportRowDTO<RatioImport>[]) =>
    response<ExcelImportResultVO<RatioImport>>(
      postRequest(`/admin/product/pattern/${id}/size-ratios/imports`, { rows }, ratioQuery(versions))
    ),
};
