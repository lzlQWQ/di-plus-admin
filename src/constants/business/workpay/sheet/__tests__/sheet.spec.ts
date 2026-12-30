import { describe, expect, it } from 'vitest';
import { eligible, itemInput, trialAmount, trialBase, qualityQuantity } from '/@/constants/business/workpay/sheet/sheet-const';

describe('工资月结和工票', () => {
  it('试算先逐票四舍五入再合计，已保存行使用服务端金额，来源数量不回传', () => {
    const ticket = { kind: 'CUT' as const, sourceId: '17', quantity: '3', price: '0.335' };
    expect(trialAmount(ticket)).toBe('1.01');
    expect(trialBase([ticket, { ...ticket, sourceId: '18' }, { id: '19', itemAmount: '2.10' }])).toBe('4.12');
    expect(itemInput(ticket)).toEqual({ kind: 'CUT', sourceId: '17', price: '0.335' });
    expect(trialAmount({ kind: 'HOURS', quantity: '100000000000000001', price: '0.005' })).toBe('500000000000000.01');
  });
  it('仅试算已完成返修且数量均可见的质检工票', () => {
    expect(qualityQuantity({ acceptedQty: '2', badQty: '1.00', repairedQty: '1' })).toBe('3');
    expect(qualityQuantity({ acceptedQty: '2', badQty: '1', repairedQty: '0' })).toBeUndefined();
    expect(qualityQuantity({ acceptedQty: '2', repairedQty: '1' })).toBeUndefined();
  });
  it('试算缺项或不足一分时不把部分工票当作全部小计', () => {
    const first = { id: '1', itemAmount: '9' };
    expect(trialBase([first])).toBeUndefined();
    expect(trialBase([first, { kind: 'QUALITY', sourceId: '7', price: '1.5' }])).toBeUndefined();
    expect(trialAmount({ kind: 'TEMP', price: '0.004', quantity: '1' })).toBeUndefined();
    expect(trialAmount({ kind: 'TEMP', price: '1e18', quantity: '1e18' })).toBeUndefined();
  });
  it('已过账工资只可冲销，作废后不再开放动作', () => {
    expect(eligible('POSTED')).toEqual(['reverse']);
    expect(eligible('APPROVED')).toEqual(['revoke', 'post']);
    expect(eligible('VOID')).toEqual([]);
    expect(eligible()).toEqual([]);
  });
  it('来源计件只提交来源和核准价格，员工和数量不随客户端篡改', () => {
    const sourceId = '961234567890123456';
    expect(itemInput({ kind: 'CUT', sourceId, price: '1.23000001', quantity: '999', processName: '伪造' })).toEqual({
      kind: 'CUT',
      sourceId,
      price: '1.23000001',
    });
    expect(itemInput({ id: sourceId, kind: 'TEMP', price: '88' })).toEqual({ id: sourceId });
  });
  it('临时工序和工时不传他单来源', () => {
    expect(itemInput({ kind: 'HOURS', sourceId: '1', quantity: '2.5', processName: '整烫', price: '18' })).toEqual({
      kind: 'HOURS', quantity: '2.5', processName: '整烫', price: '18',
    });
  });
});
