import { describe, expect, it } from 'vitest';
import { accepts, batchIssue, selectedTotal, type SettlementRow } from '/@/api/business/finance/settlement/settlement-model';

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
  it('按实际行键核对完整批次并提示混选原因，过滤后不能漏审或替换同号明细', () => {
    const all = [row('1', 'PENDING'), row('2', 'PENDING'), row('3', 'PENDING', 'CJ02'), { ...row('4', 'OPEN'), number: undefined }];
    expect(batchIssue('sale', [all[0]], all)).toContain('共 2 行');
    expect(batchIssue('sale', [all[0], all[2]], all)).toContain('一个结算号');
    expect(batchIssue('sale', [all[0], all[3]], all)).toContain('状态不同');
    expect(accepts('sale', 'reviewSettlement', [all[0], row('9', 'PENDING')], all)).toBe(false);
    expect(accepts('sale', 'reviewSettlement', [all[1], all[0]], all)).toBe(true);
  });
  it('200 行净额无浮点误差，超出上限不允许发起结算', () => {
    const lines = Array.from({ length: 200 }, (_, index) => ({
      ...row(`L${index}`, 'OPEN'), number: undefined, amount: '999999999999999999.99',
    }));
    expect(selectedTotal(lines)).toBe('199999999999999999998.00');
    expect(accepts('sale', 'transferSettlement', lines, lines)).toBe(true);
    const oversized = [...lines, row('201', 'OPEN')];
    expect(batchIssue('sale', oversized, oversized)).toContain('200');
    expect(accepts('sale', 'transferSettlement', oversized, oversized)).toBe(false);
  });
  it('正额与零净额混选不能登记支付，撤审仍可办理', () => {
    const lines = [row('1', 'REVIEWED'), { ...row('2', 'REVIEWED'), amount: '0.00' }];
    expect(accepts('coop', 'paySettlement', lines, lines)).toBe(false);
    expect(accepts('coop', 'paySettlement', [lines[0]], lines)).toBe(true);
    expect(accepts('coop', 'unreviewSettlement', lines, lines)).toBe(true);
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
