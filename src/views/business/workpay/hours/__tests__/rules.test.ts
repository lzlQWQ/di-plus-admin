import { expect, it } from 'vitest';
import { access, changes, display, kindOf } from '../rules';
import { itemInput, linked, trialAmount } from '/@/constants/business/workpay/sheet/sheet-const';
import type { Hours } from '/@/api/business/workpay/hours/hours-model';

const rights = (...denied: string[]) => access({
  permissionsReady: true,
  hasPermission: (key) => !denied.includes(key),
  canViewField: (resource, key) => !denied.includes(resource + '.' + key),
  canEditField: (resource, key) => !denied.includes(resource + '.' + key + '.write'),
});
const original: Hours = { id: '9007199254740995', version: 3, status: 'DRAFT', employeeId: '7', workDate: '2026-12-02',
  taskName: '整理样片', startTime: '08:00', endTime: '09:00', hours: '1', price: '11.12', amount: '11.12' };

it('独立事项无制单或者派工权也可登记，档案姓名失权阻止新增', () => {
  expect(rights('mps:order:query').add()).toBe(true);
  expect(rights('mps:order:query').choices().map((item) => item.value)).toEqual(['manual']);
  expect(rights('dispatch:job:query').choices().map((item) => item.value)).toEqual(['manual', 'plan']);
  expect(rights('personnelEmployee.name').add()).toBe(false);
  expect(rights('workHoursCreate.workDate.write').add()).toBe(false);
});

it('隐藏价格或工时时不能从金额、起止或手填小时推断实际工时', () => {
  expect(rights('workHours.price').view('amount')).toBe(false);
  for (const field of ['startTime', 'endTime', 'manualHours', 'amount'] as const) expect(rights('workHours.hours').view(field)).toBe(false);
  expect(rights('workHours.amount').permitted('finance', { ...original, status: 'APPROVED' })).toBe(false);
  expect(rights('workHours.amount').permitted('approve', original)).toBe(true);
});

it('状态和动作权限同时决定可执行操作，已财核不能直接撤审或作废', () => {
  const row: Hours = { ...original, status: 'FINANCED' };
  for (const action of ['void', 'revoke', 'update', 'finance', 'approve'] as const) expect(rights().permitted(action, row)).toBe(false);
  expect(rights().permitted('unfinance', row)).toBe(true);
  expect(rights('workpay:hours:unfinance').permitted('unfinance', row)).toBe(false);
  expect(rights('workpay:hours:query').permitted('approve', original)).toBe(false);
});

it('编辑仅提交显式改动，原员工、单号、核定工时与金额不可由客户端更改', () => {
  const modified = { ...original, employeeId: '888', hours: '99', number: '伪造', amount: '999', remark: '  复核  ' };
  expect(changes(modified, original, () => true, 'manual')).toEqual({ remark: '复核' });
  expect(changes({ ...modified, price: '66' }, original, (key) => key !== 'price', 'manual')).toEqual({ remark: '复核' });
  expect(changes({ ...original, manualHours: '2', startTime: undefined, endTime: undefined }, original, () => true, 'manual'))
    .toEqual({ startTime: null, endTime: null, manualHours: '2' });
});

it('派工仅传签收来源，不能冒用制单工序和工序名称', () => {
  const mixed = { dispatchId: '25', operationId: '99', planId: '777', quantity: 3, taskName: '伪造名称' };
  expect(kindOf(mixed)).toBe('dispatch');
  expect(changes(mixed, undefined, () => true, 'dispatch')).toEqual({ dispatchId: '25', quantity: 3 });
  expect(changes(mixed, undefined, () => true, 'plan')).toEqual({ operationId: '99', planId: '777', quantity: 3 });
  expect(display(mixed, 'dispatchId')).toBe('—');
});

it('工资转入保留来源版本，无权从工资表改写工单价格、数量和工序', () => {
  const entry = { kind: 'TIMED' as const, sourceId: original.id, sourceVersion: 2, processName: '整理样片', quantity: '1.25', price: '1.012' };
  expect(linked('TIMED')).toBe(true);
  expect(itemInput(entry)).toEqual({ kind: 'TIMED', sourceId: original.id, sourceVersion: 2 });
  expect(itemInput({ ...entry, id: '100' })).toEqual({ id: '100' });
  expect(trialAmount(entry)).toBe('1.27');
  expect(linked('HOURS')).toBe(false);
  expect(itemInput({ kind: 'HOURS', processName: '车间整理', quantity: '2', price: '1' }))
    .toEqual({ kind: 'HOURS', processName: '车间整理', quantity: '2', price: '1' });
});
