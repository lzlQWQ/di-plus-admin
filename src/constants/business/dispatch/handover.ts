import type { Action, Dispatch } from '/@/api/business/dispatch/dispatch-model';
import type { Id } from '/@/types/id';

// 收发角色各自随业务员工授权，仓位独立于实际盘点和库存收发。
export const handoverFields = [
  { key: 'sendTeamId', name: 'sendTeamName', label: '送出班组', source: 'personnelTeam' },
  { key: 'receiveTeamId', name: 'receiveTeamName', label: '接收班组', source: 'personnelTeam' },
  { key: 'warehouseId', name: 'warehouseName', label: '交接仓库', source: 'basicWarehouse' },
  { key: 'locationId', name: 'locationName', label: '交接库位', source: 'basicLocation' },
] as const;
export type HandoverKey = typeof handoverFields[number]['key'];
export type HandoverTeam = Extract<HandoverKey, 'sendTeamId' | 'receiveTeamId'>;

interface Authority {
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function handoverAccess(user: Authority) {
  const field = (key: string) => user.canViewField('dispatchJob', key);
  const team = () => user.hasPermission('personnel:team:query') && user.hasPermission('personnel:employee:query') &&
    user.canViewField('personnelEmployee', 'name') && user.canViewField('personnelEmployee', 'teamId') &&
    user.canViewField('personnelTeam', 'name');
  const warehouse = () => field('warehouseId') && user.hasPermission('basic:warehouse:query') && user.canViewField('basicWarehouse', 'name');
  const canSee = (key: string) => {
    if (key === 'sendTeamId') return field(key) && field('employeeId') && team();
    if (key === 'receiveTeamId') return field(key) && field('receiverId') && team();
    if (key === 'warehouseId') return warehouse();
    if (key === 'locationId') return field(key) && warehouse() && user.hasPermission('basic:location:query') &&
      user.canViewField('basicLocation', 'name') && user.canViewField('basicLocation', 'warehouseId');
    return true;
  };
  const canFill = (key: string) => {
    if (key === 'sendTeamId' || key === 'receiveTeamId') return canSee(key) &&
      user.canViewField('personnelTeam', 'production') && user.canViewField('personnelTeam', 'disabled');
    if (key === 'locationId') return canSee(key) && user.canViewField('basicLocation', 'enabled') &&
      user.canEditField('dispatchJob', 'warehouseId');
    return true;
  };
  return { canSee, canFill };
}

export function mayRecord(row: Dispatch | undefined, action: Action | undefined, key: HandoverKey) {
  if (action === 'handover') return row?.status === 'OFFLINE';
  return action === 'receive' && row?.status === 'PENDING' && row.receivedQuantity == null &&
    !row.warehouseId && (key === 'warehouseId' || key === 'locationId');
}

// 接收员工变化，或操作过程中权限缩小，均不能沿用旧选项。仅提交明确选择的值。
export function handoverPayload(draft: Record<string, unknown>, row: Dispatch | undefined, action: Action | undefined,
                                writable: (key: string) => boolean) {
  const attached: Partial<Record<HandoverKey, Id>> = {};
  for (const { key } of handoverFields) {
    if (!mayRecord(row, action, key) || !writable(key)) continue;
    const value = draft[key];
    if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)) continue;
    if (key === 'locationId' && !attached.warehouseId) continue;
    if (key === 'receiveTeamId' && !draft.receiverId) continue;
    attached[key] = value;
  }
  return attached;
}

export function clearedKeys(key: 'receiverId' | 'warehouseId') {
  return key === 'receiverId' ? ['receiveTeamId'] as const : ['locationId'] as const;
}

export function confirmedTeam(person: { id: Id; teamId?: Id }, team: { id: Id; name?: string; production?: boolean; disabled?: boolean }, requested: Id) {
  if (requested !== person.id || !person.teamId || person.teamId !== team.id || !team.name?.trim() ||
    team.production !== true || team.disabled !== false) return;
  return { value: team.id, label: team.name };
}

export function locationOptions(rows: { id: Id; warehouseId?: Id; name?: string; code?: string; enabled?: boolean }[], parent: Id) {
  const options: { value: Id; label: string }[] = [];
  for (const item of rows) {
    if (!item.id || item.warehouseId !== parent || item.enabled !== true || !item.name?.trim()) continue;
    options.push({ value: item.id, label: item.code ? item.code + ' · ' + item.name : item.name });
  }
  return options;
}
