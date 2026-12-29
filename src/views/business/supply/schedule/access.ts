import Decimal from 'decimal.js';
import type { Labor, GroupAction } from '/@/api/business/supply/schedule/schedule-model';
import type { useUserStore } from '/@/store/modules/system/user';
import type { SupplyRow } from '/@/api/business/supply/supply-api';
import type { CapacityDay, CapacityChange, LockAction, DayPlan, ScheduleQuery } from '/@/api/business/supply/schedule/schedule-model';
import { configs, labels, states } from '/@/api/business/supply/supply-meta';
import { displayDecimal } from '/@/lib/decimal';

export const scheduleLabels: Record<string, string> = {
  ...labels,
  number: '排产单号',
  bizDate: '排产日期',
  quantity: '排产数量',
  scheduleLocked: '锁排状态',
  alternatives: '候选产线',
  workers: '排班人数',
  shiftHours: '人均工时',
  minutesPerPiece: '单件分钟数',
};
export const resource = 'supplySchedule';
// 从进度页传入的订单主键独立于个人默认筛选。无效或无权时不能退化为查询全部排产。
export function orderFilter(value: unknown, readable: boolean): string | null | undefined {
  if (value === undefined) return;
  return readable && typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) ? value : null;
}
export function exportQuery(applied: ScheduleQuery) {
  return { ...applied, pageNum: 1 };
}
export const lockedLabel = (value: unknown) => (value === true ? '已锁排' : value === false ? '未锁排' : '—');
export function display(row: SupplyRow, key: string) {
  if (key === 'scheduleLocked') return lockedLabel(row[key]);
  if (key === 'status') return states[row.status] || '—';
  if (key === 'quantity' || key === 'capacity') return displayDecimal(row[key]);
  const value = String(row[key.endsWith('Id') ? key + 'Label' : key] ?? '—');
  return key.endsWith('Time') ? value.replace('T', ' ') : value;
}
export function uncertain(error: unknown) {
  const e = error as { data?: { code?: number }; response?: { status?: number } };
  const code = e?.data?.code;
  return code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403);
}

type Access = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'canEditField' | 'canViewField' | 'permissionsReady'>;
export function scheduleAccess(user: Access) {
  const can = (key: string) => user.permissionsReady && user.hasPermission('supply:schedule:query') && user.hasPermission('supply:schedule:' + key);
  const see = (code: string, ...keys: string[]) => keys.every((key) => user.canViewField(code, key));
  const factory = () => user.hasPermission('partner:factory:query') && see('partnerFactory', 'name', 'code');
  const order = () =>
    user.hasPermission('order:productionorder:query') &&
    see('productionOrder', 'orderNo', 'status', 'lines') &&
    see('productionOrderLine', 'itemId', 'itemName', 'quantity') &&
    user.hasPermission('product:item:query') &&
    see('productItem', 'name', 'code');
  const view = (key: string) => {
    if (!can('query') || !see(resource, key)) return false;
    if (key === 'factoryId') return factory();
    if (key === 'lineId') return factory() && user.hasPermission('partner:factory:lineQuery') && see('partnerFactoryLine', 'groupName');
    if (key === 'productionId') return order();
    if (key === 'mpsLineId')
      return (
        order() &&
        see(resource, 'productionId') &&
        see('productionOrder', 'adjustmentStatus') &&
        user.hasPermission('mps:order:query') &&
        see('mpsOrder', 'number', 'status', 'productionId', 'lines', 'productionLineId', 'quantity')
      );
    return true;
  };
  const writable = (key: string, adding: boolean) => view(key) && user.canEditField(adding ? resource + 'Create' : resource, key);
  const create = () => can('add') && can('transfer') && configs.Schedule.required.every((key) => writable(key, true));
  const capacities = () =>
    can('capacityQuery') &&
    user.hasPermission('basic:workday:query') &&
    see('workday', 'day', 'kind') &&
    ['factoryId', 'lineId', 'capacity', 'bizDate', 'occupied', 'available'].every(view);
  const split = () => create() && capacities() && can('split') && view('status');
  const macro = () => capacities() && ['number', 'productionId', 'status', 'quantity'].every(view);
  const sources = (row?: SupplyRow) => view('productionId') && view('factoryId') && view('lineId') && (!row?.mpsLineId || view('mpsLineId'));
  const shift = (row?: SupplyRow) =>
    capacities() &&
    can('shift') &&
    can('transfer') &&
    can('update') &&
    view('status') &&
    view('scheduleLocked') &&
    view('quantity') &&
    sources(row) &&
    writable('bizDate', false);
  const lock = (op: LockAction, row?: SupplyRow) => can(op) && view('status') && view('scheduleLocked') && sources(row);
  const capacityWrite = (adding: boolean) =>
    capacities() &&
    can(adding ? 'capacityAdd' : 'capacityUpdate') &&
    (adding ? ['factoryId', 'lineId', 'bizDate', 'capacity'] : ['capacity']).every((key) => writable(key, adding));
  const workload = (adding: boolean) => capacityWrite(adding) && can('workload') && laborFields.every((key) => writable(key, adding));
  const group = (action: GroupAction, row?: SupplyRow) =>
    can(action) && can(action === 'releaseGroup' ? 'approve' : 'reverse') && sources(row) && ['status', 'quantity', 'bizDate'].every(view);
  const chart = () => ['number', 'status', 'scheduleLocked', 'factoryId', 'lineId', 'bizDate', 'productionId', 'quantity'].every(view);
  const move = (row: SupplyRow) =>
    capacities() && can('move') && can('transfer') && can('update') && chart() && sources(row) && eligible(row, 'shift');
  return { can, view, writable, create, split, shift, lock, capacities, capacityWrite, workload, group, chart, move, macro };
}

export function eligible(row: SupplyRow | undefined, action: LockAction | 'shift') {
  return !!row?.id && row.version != null && row.status === 'DRAFT' && row.scheduleLocked === (action === 'unlock');
}
const Units = Decimal.clone({ precision: 48 });
export const laborFields = ['workers', 'shiftHours', 'minutesPerPiece'] as const;
export function laborLimit(labor: Partial<Labor>) {
  const { workers, shiftHours, minutesPerPiece } = labor;
  if (workers == null || !Number.isInteger(workers) || workers < 0 || workers > 99999) return;
  if (!shiftHours || !/^\d{1,2}(?:\.\d{1,2})?$/.test(shiftHours) || new Units(shiftHours).gt(24)) return;
  if (!minutesPerPiece || !/^\d{1,6}(?:\.\d{1,4})?$/.test(minutesPerPiece) || new Units(minutesPerPiece).lte(0)) return;
  return new Units(workers).times(shiftHours).times(60).dividedToIntegerBy(minutesPerPiece).toFixed();
}
export function amountValid(value: string | null | undefined, allowZero = false) {
  return !!value && /^\d{1,14}(?:\.\d{1,10})?$/.test(value) && (allowZero || new Units(value).gt(0));
}
export function totalQty(days: DayPlan[]) {
  return days.reduce((sum, item) => sum.plus(item.quantity), new Units(0)).toFixed();
}
export function capacityChanges(days: CapacityDay[], edits: Record<string, string | null>, writable: (adding: boolean) => boolean) {
  const changes: CapacityChange[] = [];
  for (const { bizDate, capacity, id, version, occupied } of days) {
    if (!(bizDate in edits)) continue;
    const amount = edits[bizDate];
    if (!amountValid(amount, true)) return { issue: bizDate + ' 请填写非负产能，停产填 0' };
    const next = new Units(amount!);
    if (capacity != null && next.eq(capacity)) continue;
    if (!writable(!id) || (id && version == null)) return { issue: bizDate + ' 产能权限或版本已变化，请刷新' };
    if (occupied != null && new Units(occupied).gt(0)) return { issue: bizDate + ' 已有排产，请先处理原单' };
    changes.push({ bizDate, capacity: next.toFixed(), ...(id ? { id, version } : {}) });
  }
  return { changes };
}
