import { canWrite, stockApi, type Kind, type Option } from '/@/api/business/stock/stock-api';
import { useUserStore } from '/@/store/modules/system/user';
import { captureSession, isCurrentSession } from '/@/lib/session-response';

export interface AllocationRequest {
  kind: 'allocate';
  field: 'customerId' | 'warehouseId';
  mode: 'create' | 'edit';
  codeSearch: boolean;
}

export function allocationRequest(kind: Kind, field: string, mode?: AllocationRequest['mode']): AllocationRequest | undefined {
  if (kind !== 'allocate' || !mode || (field !== 'customerId' && field !== 'warehouseId') ||
      !canWrite(kind, field, mode === 'create')) return;
  return { kind, field, mode, codeSearch: field === 'warehouseId' || useUserStore().canViewField('customer', 'code') };
}

export function currentAllocation(request: AllocationRequest) {
  return allocationRequest(request.kind, request.field, request.mode)?.codeSearch === request.codeSearch;
}

export function usableAllocation(option: Option) {
  return typeof option.value === 'string' && /^[1-9]\d*$/.test(option.value) &&
    typeof option.label === 'string' && !!option.label.trim() && option.label !== option.value &&
    (!('status' in option) || option.status === 1) && (!('disabledFlag' in option) || option.disabledFlag === false) &&
    (!('disabled' in option) || option.disabled === false) && (!('enabled' in option) || option.enabled === true);
}

// 仓库仅查配货单可操作的业务仓。查找及确认均不用列表的 warehouseFilter，也不用全局档案补齐。
export async function allocationOptions(request: AllocationRequest, keyword?: string) {
  if (!currentAllocation(request)) return [];
  const session = captureSession();
  const { data } = await stockApi('allocate').options(request.field, keyword);
  if (!isCurrentSession(session) || !currentAllocation(request)) return [];
  return data.filter(usableAllocation).map(({ value, label, version }) => ({
    id: value, label, ...(typeof version === 'number' ? { version } : {}),
  }));
}
