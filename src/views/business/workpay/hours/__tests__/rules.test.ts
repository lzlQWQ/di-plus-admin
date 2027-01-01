import { expect, it } from 'vitest';
import { access, changes, display, kindOf, splitHours, splitIssue } from '../rules';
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

it('分项须和总小时一起可见，同时授权才可编辑，原单价和财核规则不受影响', () => {
  for (const key of ['regularHours', 'overtimeHours'] as const) {
    for (const hidden of ['regularHours', 'overtimeHours', 'hours']) {
      expect(rights('workHours.' + hidden).view(key)).toBe(false);
    }
    expect(rights('workHours.overtimeHours.write').write(key, original)).toBe(false);
    expect(rights('workHoursCreate.regularHours.write').write(key)).toBe(false);
    expect(rights().write(key, original)).toBe(true);
    expect(rights('workHours.' + key).permitted('finance', { ...original, status: 'APPROVED' })).toBe(true);
  }
});

it('有合计的原单不推算分项，修改备注不补零，明确的 0 小时保留', () => {
  expect(display(original, 'regularHours')).toBe('未登记');
  expect(splitHours(original)).toEqual({ total: '', issue: '' });
  expect(changes({ ...original, remark: '备注' }, original, () => true, 'manual')).toEqual({ remark: '备注' });
  const pair = { regularHours: '1', overtimeHours: '0' };
  const saved = { ...original, ...pair };
  expect(display(saved, 'overtimeHours')).toBe('0');
  expect(changes(saved, original, () => true, 'manual')).toEqual(pair);
  expect(changes({ ...saved, regularHours: '0.5' }, saved, () => true, 'manual'))
    .toEqual({ regularHours: '0.5', overtimeHours: '0' });
  expect(changes({ ...saved, regularHours: null, overtimeHours: null }, saved, () => true, 'manual'))
    .toEqual({ regularHours: null, overtimeHours: null });
  expect(changes(saved, original, (key) => key !== 'overtimeHours', 'manual')).toEqual({});
});

it('核准时段按分钟换算到八位，手填按十进制精确核对，不能超时或省略一项', () => {
  const minute = { ...original, endTime: '08:01', regularHours: '0.01000000', overtimeHours: '0.00666667' };
  expect(splitIssue(minute, true)).toBe('');
  expect(!!splitIssue({ ...minute, overtimeHours: '0.00666666' }, true)).toBe(true);
  const manual = { manualHours: '0.3', regularHours: '0.1', overtimeHours: '0.2' };
  expect(splitHours(manual).total).toBe('0.3');
  expect(splitIssue(manual, false)).toBe('');
  expect(splitIssue({ ...original, startTime: undefined, regularHours: '1', overtimeHours: '0' }, true)).toBe('');
  for (const overtimeHours of [undefined, '-0.2', '0.200000001', '24', '0.19999999']) {
    expect(!!splitIssue({ ...manual, overtimeHours }, false)).toBe(true);
  }
  expect(!!splitIssue({ manualHours: '0', regularHours: '0', overtimeHours: '0' }, false)).toBe(true);
});
