import { describe, expect, it } from 'vitest';
import { accepts, type SettlementRow } from '/@/api/business/finance/settlement/settlement-model';

const row = (lineId: string, status: SettlementRow['status'], number = 'CJ01'): SettlementRow => ({
  lineId, status, number, sequence: 1, original: '20.00', amount: '20.00',
});

describe('结算行操作', () => {
  it('出货结算必须按完整结算号办理财审', () => {
    const lines = [row('1', 'PENDING'), row('2', 'PENDING')];
    expect(accepts('sale', 'reviewSettlement', lines.slice(1), lines)).toBe(false);
    expect(accepts('sale', 'reviewSettlement', lines, lines)).toBe(true);
    expect(accepts('sale', 'reviewSettlement', [lines[0], lines[0]], lines)).toBe(false);
    expect(accepts('sale', 'reviewSettlement', [lines[0], row('3', 'PENDING', 'CJ02')], lines)).toBe(false);
  });
  it('关闭后恢复待结，禁止直接转单', () => {
    const lines = [row('1', 'CLOSED')];
    expect(accepts('sale', 'transferSettlement', lines, lines)).toBe(false);
    expect(accepts('sale', 'reopenSettlement', lines, lines)).toBe(true);
  });
  it('已登记的支付需先冲销，费用不可重复生成', () => {
    const paid = [row('1', 'PAID')];
    expect(accepts('coop', 'adjustSettlement', paid, paid)).toBe(false);
    expect(accepts('coop', 'paySettlement', paid, paid)).toBe(false);
    expect(accepts('coop', 'reversePayment', paid, paid)).toBe(true);
    const charged = [{ ...row('2', 'PENDING'), consumption: '核销01' }];
    expect(accepts('coop', 'generateFee', charged, charged)).toBe(false);
  });
});
