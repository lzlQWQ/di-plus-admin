import { useUserStore } from '/@/store/modules/system/user';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';

type Owner = 'partnerFactory' | 'partnerSupplier';
type Field = 'covenantId' | 'currencyId';
export interface PartnerRequest {
  kind: 'partnerBasic';
  owner: Owner;
  field: Field;
  creating: boolean;
  codeSearch: boolean;
  grouped: boolean;
  unlimited: true;
}
export interface BrandRequest {
  kind: 'brands';
  creating: boolean;
  showCode: boolean;
  showName: boolean;
  excluded: Id[];
}
export interface BasicOption {
  id: Id;
  label: string;
  version?: number;
}

export function partnerRequest(owner: Owner, field: Field, creating: boolean): PartnerRequest | undefined {
  const user = useUserStore();
  const prefix = owner === 'partnerFactory' ? 'partner:factory:' : 'partner:supplier:';
  const currency = field === 'currencyId';
  const source = currency ? 'basicCurrency' : 'basicCovenant';
  // 合同条款的新增填写权单独登记。币种仍沿用主档字段权。
  if (!user.permissionsReady || !user.hasPermission(prefix + 'query') || !user.hasPermission(prefix + (creating ? 'create' : 'update')) ||
      !user.canViewField(owner, field) || !user.canEditField(!currency && creating ? owner + 'Create' : owner, field) ||
      !user.hasPermission(currency ? 'basic:currency:query' : 'basic:covenant:query') ||
      !user.canViewField(source, 'name') || !user.canViewField(source, currency ? 'code' : 'covenantType')) return;
  const grouped = currency && user.canViewField(source, 'standardId') && user.canViewField(source, 'baseFlag');
  return { kind: 'partnerBasic', owner, field, creating, codeSearch: currency, grouped, unlimited: true };
}

export function brandRequest(creating: boolean, excluded: Id[]): BrandRequest | undefined {
  const user = useUserStore();
  if (!user.permissionsReady || !user.hasPermission('customer:archive:query') ||
      !user.hasPermission(creating ? 'customer:archive:create' : 'customer:archive:update') ||
      !user.canViewField('customer', 'brandIds') || !user.canEditField('customer', 'brandIds') ||
      !user.hasPermission('product:brand:query')) return;
  const showCode = user.canViewField('productBrand', 'code');
  const showName = user.canViewField('productBrand', 'name');
  if (!showName && !showCode) return;
  return { kind: 'brands', creating, showCode, showName, excluded };
}

export function currentRequest(request: PartnerRequest | BrandRequest) {
  if (request.kind === 'brands') {
    const current = brandRequest(request.creating, request.excluded);
    return current && current.showCode === request.showCode && current.showName === request.showName;
  }
  const current = partnerRequest(request.owner, request.field, request.creating);
  return current && current.codeSearch === request.codeSearch && current.grouped === request.grouped;
}

type SourceOption = SelectOption & { version?: number; disabled?: boolean; disabledFlag?: boolean; status?: number };

// 这三种平铺下拉均返回完整的可用集合。只筛选服务端实际授权的标签，不另查全局列表、历史名称或同名记录。
export async function basicOptions(request: PartnerRequest | BrandRequest, word?: string): Promise<BasicOption[]> {
  if (!currentRequest(request)) return [];
  const session = captureSession();
  const { COMMON_SELECT_LOADER_MAP } = await import('/@/components/system/common-select/loaders');
  if (!isCurrentSession(session) || !currentRequest(request)) return [];
  const key = request.kind === 'brands' ? 'productBrand' : request.field === 'currencyId' ? 'basicCurrency' : 'basicCovenant';
  const options: SourceOption[] = await COMMON_SELECT_LOADER_MAP[key]();
  if (!isCurrentSession(session) || !currentRequest(request)) return [];
  const term = word?.trim().toLocaleLowerCase();
  const counts = new Map<Id, number>();
  const excluded = new Set(request.kind === 'brands' ? request.excluded : []);
  for (const { value } of options) if (typeof value === 'string') counts.set(value, (counts.get(value) ?? 0) + 1);
  return options.flatMap(row => {
    const { value, label, version } = row;
    if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || counts.get(value) !== 1 || excluded.has(value) ||
        typeof label !== 'string' || !label.trim() || label === value || (term && !label.toLocaleLowerCase().includes(term)) ||
        ('status' in row && row.status !== 1) || ('disabledFlag' in row && row.disabledFlag !== false) ||
        ('disabled' in row && row.disabled !== false)) return [];
    return [{ id: value, label, ...(typeof version === 'number' ? { version } : {}) }];
  });
}
