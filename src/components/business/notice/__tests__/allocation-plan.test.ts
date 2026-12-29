import { describe, expect, it } from 'vitest';
import type { AllocationInput, Line } from '/@/api/business/notice/notice-model';
import { allocationPlan, fillLine, scanLine } from '../allocation-plan';

const lineA = '9007199254740992';
const lineB = '9007199254740993';
const lots = [
  { value: 'A', label: '甲', remaining: '10.00000000' },
  { value: 'B', label: '乙', remaining: '5.00000000' },
];
const limits = new Map(lots.map(({ value, remaining }) => [value, remaining]));
const lines = [
  { id: lineA, quantity: '6' },
  { id: lineB, quantity: '7' },
];
const row = (lineId: string, lotId: string, quantity: string) => ({ lineId, lotId, quantity });
const plan = (entries: AllocationInput[], source: Line[] = lines) => allocationPlan(source, entries, limits);

describe('领料通知按批次分配', () => {
  it('按扫码顺序扣除跨行预占，再截取最后一批，保留批号原文', () => {
    const entered = [row(lineA, 'A', '6')];
    const options = [{ ...lots[0], label: '001x' }, { ...lots[1], label: '001X' }];
    expect(scanLine('001x\r\n001X\n', lineB, options, plan(entered), entered).added).toEqual([
      { ...row(lineB, 'A', '4'), scanCode: '001x' },
      { ...row(lineB, 'B', '3'), scanCode: '001X' },
    ]);
    expect(entered).toEqual([row(lineA, 'A', '6')]);
  });
  it('重复、无法识别、同码多批或超出待配量均不追加部分明细', () => {
    for (const text of ['甲\n乙', '乙\n丙', '乙\n乙', '甲\t乙', '乙\n' + 'x'.repeat(65)]) {
      expect(scanLine(text, lineA, lots, plan([]), [])).toEqual({ added: [], issue: expect.any(String) });
    }
    const ambiguous = [lots[0], { ...lots[1], label: '甲' }];
    expect(scanLine('甲', lineA, ambiguous, plan([]), []).added).toEqual([]);
    const selected = [row(lineA, 'A', '1')];
    expect(scanLine('甲', lineA, lots, plan(selected), selected).added).toEqual([]);
  });
  it('合并不同明细使用的同一批次，不能各自拿到整批库存', () => {
    const result = plan([row(lineA, 'A', '6'), row(lineB, 'A', '7')]);
    expect(result.issue).toMatchObject({ lineId: lineB, reason: expect.stringContaining('跨行') });
    expect(result.used.get('A')?.toFixed()).toBe('13');
  });
  it('跨批补齐保留手工数量，跳过已填批次和重复候选', () => {
    const entered = [row(lineA, 'A', '6'), row(lineB, 'B', '3')];
    const added = fillLine(lineB, [lots[1], ...lots], plan(entered), entered);
    expect(added).toEqual([row(lineB, 'A', '4')]);
    const result = plan([...entered, ...added]);
    expect(result.completed).toBe(2);
    expect(result.issue).toBeUndefined();
  });
  it('库存不足时只使用可用部分，拦截未完成的整单提交', () => {
    const entered = [row(lineA, 'A', '6')];
    const added = fillLine(lineB, [lots[0], lots[0]], plan(entered), entered);
    expect(added).toEqual([row(lineB, 'A', '4')]);
    expect(plan([...entered, ...added]).issue).toMatchObject({ lineId: lineB, reason: '还需分配 3' });
  });
  it('保留 16 位整数、8 位小数和指数返回的最小量', () => {
    const quantity = '9999999999999999.99999999';
    const result = allocationPlan(
      [{ id: lineA, quantity }],
      [row(lineA, 'A', '9999999999999999.99999998'), row(lineA, 'B', '0.00000001')],
      new Map([
        ['A', quantity],
        ['B', '1E-8'],
      ])
    );
    expect(result.issue).toBeUndefined();
    expect(result.totals.get(lineA)?.toFixed()).toEqual(quantity);
  });
  it.each(['0', '-1', '0.000000001', '10000000000000000', 'NaN', ''])('拒绝数量 %s', (value) => {
    expect(plan([row(lineA, 'A', value)]).issue?.reason).toContain('大于零');
  });
  it('拒绝重复配库、批次缺失、越界明细和无来源通知', () => {
    expect(plan([row(lineA, 'A', '2'), row(lineA, 'A', '4')]).issue?.reason).toContain('变化');
    expect(plan([row(lineA, 'C', '6')]).issue?.reason).toContain('可用量');
    expect(plan([row('old', 'A', '6')]).issue?.reason).toContain('变化');
    expect(plan([], []).issue).toBeDefined();
    expect(plan([], [{}]).issue).toBeDefined();
  });
  it('单行超量时定位对应通知行，补齐不会自动改写历史输入', () => {
    const entered = [row(lineA, 'A', '7')];
    expect(plan(entered).issue).toEqual({ lineId: lineA, reason: '超出通知数量 1' });
    expect(fillLine(lineA, lots, plan(entered), entered)).toEqual([]);
  });
});
