import { describe, it, expect } from 'vitest';
import { draftPatch, targetKind, transfers, transitions, requiredFor } from '/@/api/business/stock/incoming/incoming-model';

describe('客供来料加工', () => {
  it('发货可以退回或结算，退回自动形成抵减单', () => {
    expect(transfers.SHIPMENT).toEqual(['return', 'settle']);
    expect(targetKind('settle', 'RETURN')).toBe('CREDIT');
    expect(targetKind('settle', 'SHIPMENT')).toBe('SETTLEMENT');
    expect(transfers.CREDIT).toEqual([]);
  });
  it('收货转入只提交批次与业务字段，不带出客户、工价或旧单号', () => {
    const patch = draftPatch(
      { kind: 'RECEIPT', number: 'IC-1', customerId: '981', price: '6.0', barcode: '00006', quantity: '1.000001', remark: '隐藏' },
      {},
      (k) => k !== 'remark'
    );
    expect(patch).toEqual({ barcode: '00006', quantity: '1.000001' });
    expect(requiredFor('RECEIPT')).toContain('barcode');
  });
  it('无权修改、显式清空、空字符串及价格零分别处理', () => {
    const old = { id: '9007199254740995', version: 0, remark: '原备注', customerItem: 'A', price: '5.0', part: '左' };
    expect(
      draftPatch({ ...old, kind: 'BOARD', customerItem: 'B', price: '0', remark: '', part: undefined }, old, (k) => k !== 'customerItem')
    ).toEqual({ price: '0', remark: '', part: null });
    expect(draftPatch({ ...old, kind: 'BOARD' }, old, () => true)).toEqual({});
  });
  it('状态不允许跳过审核、重复过账、作废后再次审核', () => {
    expect(transitions.DRAFT).toEqual(['approve', 'cancel']);
    expect(transitions.APPROVED).toEqual(['post', 'unapprove']);
    expect(transitions.POSTED).toEqual(['reverse']);
    expect(transitions.CANCELLED).toEqual([]);
    expect(transitions.REVERSED).toEqual([]);
  });
});
