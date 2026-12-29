import { describe, expect, it } from 'vitest';
import { eligible, itemInput } from '/@/constants/business/workpay/sheet/sheet-const';

describe('工资月结和工票', () => {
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
