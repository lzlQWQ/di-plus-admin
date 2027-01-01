import { expect, it } from 'vitest';
import { closureAction, closureReadback, closureUpdate, costAccess, type CostClosure } from '../cost-model';

const row: CostClosure = {
  id: '9007199254741111', version: 5, seq: 0, revision: 3, number: 'ZD-1', state: 'PENDING',
  totalQuantity: '3', baseAmount: '100.00000001', allocated: '3.01', totalAmount: '103.01000001', unitCost: '34.33666667',
  fingerprint: 'c'.repeat(64), current: false,
  sources: [{ number: 'CS-1', date: '2026-12-29', status: 'APPROVED', allocated: '3.01' }],
};
const access = (denied = '') => costAccess({
  permissionsReady: denied !== 'loading',
  hasPermission: (key) => denied !== key,
  canViewField: (resource, key) => denied !== resource + '.' + key,
});
const collected: CostClosure = { ...row, state: 'COLLECTED', current: true, seq: 1 };
const closed: CostClosure = { ...row, state: 'CLOSED', seq: 2, reason: '已复核' };

it('查询需要查看分摊归集及原制单、分摊、明细和金额授权，原确认和自动采集不能替代', () => {
  expect(access().allocations()).toBe(true);
  for (const key of [
    'loading', 'mps:cost:allocation', 'mps:cost:query', 'cost:share:query', 'mps:order:query', 'product:item:query',
    'mpsCost.totalAmount', 'mpsCostLine.price', 'mpsOrder.lines', 'costShare.status', 'costShare.amount',
    'costShareProject.mpsId', 'costShareProject.allocated', 'mpsCostClosure.sources', 'mpsCostClosure.unitCost',
  ]) expect(access(key).allocations()).toBe(false);
  expect(access('mps:cost:collect').allocations()).toBe(true);
  expect(access('mpsCostClosure.reason').allocations()).toBe(true);
  expect(access('mpsCostClosure.operationTime').allocations()).toBe(true);
});
it('初次、依据变更及解结后都须采集，同版已经采集后仅可结案', () => {
  expect(closureAction(row)).toBe('aggregate');
  expect(closureAction(collected)).toBe('close');
  expect(closureAction({ ...collected, current: false })).toBe('aggregate');
  expect(closureAction(closed)).toBe('reopen');
  expect(closureAction({ ...closed, state: 'REOPENED', seq: 3 })).toBe('aggregate');
});
it('归集历史、残缺记录和跨状态动作不能生成提交内容', () => {
  expect(closureAction({ ...closed, fingerprint: undefined })).toBe(undefined);
  expect(closureAction({ ...row, version: undefined })).toBe(undefined);
  expect(closureAction({ ...row, revision: 0 })).toBe(undefined);
  expect(closureUpdate(collected, 'reopen')).toBe(undefined);
  expect(closureUpdate(closed, 'aggregate')).toBe(undefined);
  expect(closureUpdate(row, 'close')).toBe(undefined);
});
it('不会提交金额、其他制单行、工资、旧结案说明或分摊主键', () => {
  expect(closureUpdate(closed, 'reopen')).toEqual({
    id: row.id, version: 5, revision: 3, seq: 2, fingerprint: row.fingerprint,
  });
});
it('写后回读必须命中同一制单和修订的连续事件及实际动作，不以 HTTP 成功代替', () => {
  const body = closureUpdate(row, 'aggregate')!;
  expect(closureReadback(body, 'aggregate', collected)).toBe(true);
  for (const result of [
    undefined, row, closed, { ...collected, current: false }, { ...collected, seq: 2 },
    { ...collected, id: '9007199254741112' }, { ...collected, revision: 4 }, { ...collected, fingerprint: 'x' },
  ]) expect(closureReadback(body, 'aggregate', result)).toBe(false);
  expect(closureReadback(closureUpdate(collected, 'close')!, 'close', closed)).toBe(true);
});
