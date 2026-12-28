import type { SessionRequestConfig } from '/@/lib/axios';
import { getDownload, deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ExcelImportApi, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import { WAREHOUSE_BUSINESS_ENUM } from '/@/constants/business/basic/warehouse-rule/warehouse-rule-const';
import type { RecommendationContext, RuleImportRow, RuleInput, RuleLink, RuleQuery, WarehouseRuleVO } from './warehouse-rule-model';

type RuleKey = Pick<WarehouseRuleVO, 'id' | 'version'>;
type Option = { value: Id; label: string };
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;

export const warehouseRuleApi = {
  exportExcel: (params: RuleQuery) => getDownload('/admin/basic/warehouse-rule/exports', params),
  queryPage: (params: PageParamModel & RuleQuery) =>
    response<PageResultModel<WarehouseRuleVO>>(getRequest('/admin/basic/warehouse-rule/page', params)),
  queryDetail: (id: Id) => response<WarehouseRuleVO>(getRequest(`/admin/basic/warehouse-rule/${id}`)),
  queryOptions: (
    field: RuleLink,
    {
      business,
      keyword,
      selectedId,
      categoryId,
      filter,
    }: {
      business?: string;
      keyword?: string;
      selectedId?: Id;
      categoryId?: Id;
      filter?: boolean;
    } = {}
  ) =>
    response<Option[]>(
      getRequest('/admin/basic/warehouse-rule/options', {
        field,
        keyword,
        selectedId,
        filter,
        business: field === 'departmentId' ? undefined : business,
        categoryId: field === 'warehouseId' ? categoryId : undefined,
      })
    ),
  create: (data: RuleInput, config?: SessionRequestConfig) => response<Id>(postRequest('/admin/basic/warehouse-rule', data, config)),
  update: (data: RuleInput & RuleKey, config?: SessionRequestConfig) => response<void>(putRequest('/admin/basic/warehouse-rule', data, config)),
  delete: (data: RuleKey) => response<void>(deleteRequest('/admin/basic/warehouse-rule', data)),
  updateDisabled: ({ disabledFlag, id, version }: RuleKey & { disabledFlag: boolean }) =>
    response<void>(
      disabledFlag
        ? putRequest('/admin/basic/warehouse-rule/disable', { id, version })
        : putRequest('/admin/basic/warehouse-rule/enable', { id, version })
    ),
};

export const importRules: ExcelImportApi<RuleImportRow> = {
  downloadTemplate: () => getDownload('/admin/basic/warehouse-rule/import-template'),
  async importExcel(file) {
    const body = new FormData();
    body.append('file', file);
    return (await postRequest('/admin/basic/warehouse-rule/imports/excel', body)).data as ExcelImportResultVO<RuleImportRow>;
  },
  async importRows(rows) {
    return (await postRequest('/admin/basic/warehouse-rule/imports', { rows })).data as ExcelImportResultVO<RuleImportRow>;
  },
};

// 规则只返回本次操作可用的仓库。空结果不回退到列表首项，也不跨账号或表单缓存推荐仓。
export async function recommendWarehouse(area: 'stock' | 'cooperation' | 'supply', kind: string, { field, ...source }: RecommendationContext) {
  const target = field === 'targetWarehouseId';
  if (target && (area !== 'stock' || kind !== 'transfer')) return;
  const business = target ? 'transferin' : kind.toLowerCase();
  if (!Object.hasOwn(WAREHOUSE_BUSINESS_ENUM, business)) return;
  const { data } = await response<Option[]>(getRequest('/admin/basic/warehouse-rule/recommendation', { business, ...source }));
  const match = data?.length === 1 && data[0];
  if (match && match.value && match.label) return { id: match.value, label: match.label };
}
