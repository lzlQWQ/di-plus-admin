import { describe, expect, it } from 'vitest';
import {
  amountValid,
  laborLimit,
  hourColumns,
  hourValue,
  capacityChanges,
  display,
  eligible,
  lockedLabel,
  scheduleAccess,
  totalQty,
  uncertain,
  orderFilter,
  exportQuery,
} from '../access';
import type { CapacityDay } from '/@/api/business/supply/schedule/schedule-model';

function rights(...denied: string[]) {
  return scheduleAccess({
    permissionsReady: true,
    hasPermission: (key) => !denied.includes(key),
    canViewField: (code, key) => !denied.includes(code + '.' + key),
    canEditField: (code, key) => !denied.includes(code + '.' + key + '.write'),
  });
}
const row = { id: '9007199254741008', version: 0, status: 'DRAFT', number: 'PC01', scheduleLocked: false };
const date = '2026-12-31';
const existing: CapacityDay = { id: row.id, version: 0, bizDate: date, working: true, capacity: '100.0000000000', occupied: '0' };
const empty: CapacityDay = { bizDate: '2027-01-01', working: false, occupied: '0' };
describe('生产排产授权及分日计划', () => {
  it('宏观计划沿用产线日历和排产、生产订单、款号的查看权，无须编辑权', () => {
    expect(rights('supply:schedule:capacityUpdate', 'supply:schedule:approve', 'supplySchedule.quantity.write').macro()).toBe(true);
    for (const denied of [
      'supply:schedule:query',
      'supply:schedule:capacityQuery',
      'basic:workday:query',
      'partner:factory:lineQuery',
      'partnerFactory.name',
      'supplySchedule.number',
      'supplySchedule.occupied',
      'supplySchedule.available',
      'supplySchedule.status',
      'supplySchedule.quantity',
      'supplySchedule.productionId',
      'productionOrderLine.itemName',
      'product:item:query',
    ]) {
      expect(rights(denied).macro(), denied).toBe(false);
    }
  });
  it('查看已保存的人时无需维护权，任一分项撤权后只保留原产线合计', () => {
    const read = rights('supply:schedule:capacityUpdate', 'supply:schedule:workload', 'personnel:capacity:update');
    expect(read.hours()).toBe(true);
    expect(read.hourParts()).toBe(true);
    expect(hourColumns(read.hours(), read.hourParts()).map((c) => c.title)).toEqual(['合计人时', '正班人时', '加班人时', '工时说明']);
    for (const key of ['personnel:team:query', 'personnel:capacity:query', 'personnelTeam.name', 'personnelTeam.scheduled',
      'personnelTeam.disabled', 'personnelCapacity.teamId', 'personnelCapacity.workDate', 'personnelCapacity.hours',
      'personnelCapacity.extraHours', 'personnelCapacity.people', 'personnelCapacity.extraPeople', 'personnelCapacity.personHours']) {
      const restricted = rights(key);
      expect(restricted.hours()).toBe(true);
      expect(restricted.hourParts()).toBe(false);
      expect(hourColumns(restricted.hours(), restricted.hourParts()).map((c) => c.title)).toEqual(['合计人时', '工时说明']);
    }
    for (const key of ['supplySchedule.workers', 'supplySchedule.shiftHours', 'supplySchedule.minutesPerPiece', 'supply:schedule:capacityQuery']) {
      const hidden = rights(key);
      expect(hourColumns(hidden.hours(), hidden.hourParts())).toEqual([]);
    }
  });
  it('同一显示口径区分缺记录、只有合计、零加班和不可见分项', () => {
    const value = { total: '87.50', regular: '80.00', extra: '7.50' };
    expect(hourValue(value, 'regularPersonHours', true)).toBe('80');
    expect(hourValue(value, 'extraPersonHours', true)).toBe('7.5');
    expect(hourValue(value, 'totalPersonHours', false)).toBe('87.5');
    expect(hourValue(value, 'extraPersonHours', false)).toBe('—');
    expect(hourValue({ total: '87.50' }, 'hourStatus', true)).toBe('仅合计');
    expect(hourValue({ ...value, extra: '2' }, 'regularPersonHours', true)).toBe('—');
    expect(hourValue({ ...value, extra: '0', regular: '87.50' }, 'extraPersonHours', true)).toBe('0');
    expect(hourValue(undefined, 'hourStatus', true)).toBe('无完整工时');
  });
  it('人数和工时按整件向下取整，零工时停工，拒绝无效分钟数', () => {
    const labor = { workers: 1, shiftHours: '1', minutesPerPiece: '20.0001' };
    expect(laborLimit(labor)).toBe('2');
    expect(laborLimit({ ...labor, workers: 0 })).toBe('0');
    expect(laborLimit({ ...labor, minutesPerPiece: '0' })).toBeUndefined();
    expect(laborLimit({ ...labor, shiftHours: '24.01' })).toBeUndefined();
  });
  it('工时、分组审核、分组冲销、调整分别复核独立权限', () => {
    expect(rights().workload(true)).toBe(true);
    expect(rights('supplyScheduleCreate.workers.write').workload(true)).toBe(false);
    expect(rights('supplySchedule.minutesPerPiece.write').workload(false)).toBe(false);
    expect(rights('supply:schedule:workload').workload(true)).toBe(false);
    expect(rights('supply:schedule:approve').group('releaseGroup')).toBe(false);
    expect(rights('supply:schedule:reverseGroup').group('reverseGroup')).toBe(false);
    expect(rights('supply:schedule:reverse').group('reverseGroup')).toBe(false);
    expect(rights('supplySchedule.lineId').chart()).toBe(false);
    expect(rights('supply:schedule:move').move(row)).toBe(false);
    expect(rights().move({ ...row, scheduleLocked: true })).toBe(false);
    expect(rights().move(row)).toBe(true);
  });
  it('进度页按订单主键过滤，切换和清空后导出沿用当前条件，无权或无效时拒绝查询', () => {
    for (const id of ['90071992547409931', '103', undefined]) {
      const orderId = orderFilter(id, true);
      expect(orderId).toBe(id);
      const applied = { orderId: orderId ?? undefined, pageNum: 4, pageSize: 20, scheduleLocked: false };
      expect(exportQuery(applied)).toEqual({ ...applied, pageNum: 1 });
      expect(applied.pageNum).toBe(4);
    }
    expect(orderFilter('103', false)).toBeNull();
    for (const invalid of [['1', '2'], '-2', '0', '', null]) expect(orderFilter(invalid, true)).toBeNull();
  });
  it('拆分要求查询、制单来源以外的全部必填项和独立操作权', () => {
    expect(rights().split()).toBe(true);
    for (const denied of [
      'supply:schedule:query',
      'supply:schedule:transfer',
      'supply:schedule:split',
      'supply:schedule:add',
      'supplyScheduleCreate.quantity.write',
      'supplySchedule.factoryId',
      'supplySchedule.status',
      'product:item:query',
      'productionOrder.lines',
      'productionOrderLine.quantity',
    ]) {
      expect(rights(denied).split()).toBe(false);
    }
    expect(rights('mps:order:query').split()).toBe(true);
    expect(rights('mps:order:query').writable('mpsLineId', true)).toBe(false);
  });
  it('列表和产能复核来源，工厂、生产线、工作日历或占用字段缺失都不查产能', () => {
    for (const denied of [
      'supply:schedule:capacityQuery',
      'partner:factory:query',
      'partner:factory:lineQuery',
      'partnerFactoryLine.groupName',
      'partnerFactory.name',
      'basic:workday:query',
      'workday.day',
      'workday.kind',
      'supplySchedule.occupied',
      'supplySchedule.available',
    ]) {
      expect(rights(denied).capacities()).toBe(false);
      expect(rights(denied).shift()).toBe(false);
      expect(rights(denied).split()).toBe(false);
    }
  });
  it('产能新增和修改独立，不从排产单权限推断', () => {
    expect(rights('supply:schedule:capacityAdd').capacityWrite(true)).toBe(false);
    expect(rights('supply:schedule:capacityUpdate').capacityWrite(false)).toBe(false);
    expect(rights('supplyScheduleCreate.capacity.write').capacityWrite(false)).toBe(true);
    expect(rights('supplyScheduleCreate.capacity.write').capacityWrite(true)).toBe(false);
    expect(rights('supplySchedule.capacity.write').capacityWrite(false)).toBe(false);
    expect(rights('supplySchedule.capacity.write').capacityWrite(true)).toBe(true);
  });
  it('锁排、解锁和顺延不得互相替代', () => {
    expect(rights('supply:schedule:lock').lock('unlock')).toBe(true);
    expect(rights('supply:schedule:lock').lock('lock')).toBe(false);
    expect(rights('supply:schedule:unlock').lock('unlock')).toBe(false);
    expect(rights('supplySchedule.scheduleLocked').lock('lock')).toBe(false);
    expect(rights('supply:schedule:shift').shift()).toBe(false);
    expect(rights('supplySchedule.bizDate.write').shift()).toBe(false);
    expect(rights('supplySchedule.capacity.write').shift()).toBe(true);
    expect(rights('supplySchedule.productionId').shift()).toBe(false);
    expect(rights('supplySchedule.factoryId').lock('lock')).toBe(false);
    expect(rights('supplySchedule.lineId').lock('unlock')).toBe(false);
    expect(rights('supplySchedule.productionId').lock('lock')).toBe(false);
    expect(rights('mps:order:query').lock('lock', { ...row, mpsLineId: '1' })).toBe(false);
    expect(rights('mps:order:query').shift({ ...row, mpsLineId: '1' })).toBe(false);
  });
  it('只有未锁的草稿能顺延，缺少状态不按未锁处理', () => {
    expect(eligible(row, 'lock')).toBe(true);
    expect(eligible(row, 'shift')).toBe(true);
    expect(eligible({ ...row, scheduleLocked: true }, 'unlock')).toBe(true);
    expect(eligible({ ...row, scheduleLocked: true }, 'shift')).toBe(false);
    expect(eligible({ ...row, status: 'APPROVED' }, 'shift')).toBe(false);
    expect(eligible({ ...row, scheduleLocked: undefined }, 'lock')).toBe(false);
    expect(lockedLabel(undefined)).toBe('—');
    expect(display({ ...row, lineId: '007' }, 'lineId')).toBe('—');
  });
  it('本次总量和单日产能不接受负值或精度溢出，只有配置产能可设零', () => {
    expect(amountValid('0')).toBe(false);
    expect(amountValid('0', true)).toBe(true);
    expect(amountValid('0.0000000001')).toBe(true);
    for (const input of ['-1', 'Infinity', '1e2', '0.00000000001', '100000000000000']) expect(amountValid(input, true)).toBe(false);
    expect(
      totalQty([
        { bizDate: date, quantity: '99999999999999', capacity: '99999999999999' },
        { bizDate: '2027-01-01', quantity: '0.0000000001', capacity: '1' },
      ])
    ).toBe('99999999999999.0000000001');
  });
  it('按日期生成差异，仅向已有配置传原主键和原版本，零不被清除', () => {
    const result = capacityChanges([existing, empty], { [date]: '0', [empty.bizDate]: '100.0010' }, () => true);
    expect(result.changes).toEqual([
      { bizDate: date, capacity: '0', id: row.id, version: 0 },
      { bizDate: empty.bizDate, capacity: '100.001' },
    ]);
    expect(capacityChanges([existing], { [date]: '100' }, () => true).changes).toEqual([]);
  });
  it('已被占用、权限不足、版本丢失或空白不出请求', () => {
    for (const item of [
      { ...existing, occupied: '0.000001' },
      { ...existing, version: undefined },
    ]) {
      expect(capacityChanges([item], { [date]: '0' }, () => true).issue).toBeTruthy();
    }
    expect(capacityChanges([existing], { [date]: '2' }, () => false).issue).toBeTruthy();
    expect(capacityChanges([existing], { [date]: null }, () => true).issue).toBeTruthy();
  });
  it('结果未知或版本失效须离开旧草稿，普通业务错误保留原输入', () => {
    expect(uncertain({ data: { code: 30004 } })).toBe(true);
    expect(uncertain({ data: { code: 30038 } })).toBe(true);
    expect(uncertain(new Error('timeout'))).toBe(true);
    expect(uncertain({ data: { code: 10001 } })).toBe(false);
  });
});
