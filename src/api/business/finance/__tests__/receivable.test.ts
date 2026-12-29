import { describe, expect, it } from 'vitest';
import { canReviewReceivable, config } from '/@/api/business/finance/finance-model';
import type { FinanceDocument } from '/@/api/business/finance/finance-api';

describe('应收复核与开票', () => {
  const row: FinanceDocument = {
    id: '9007199254740993',
    version: 1,
    partnerId: '12',
    currencyId: '8',
    totalAmount: '12.30',
    baseAmount: '12.30',
    status: 'APPROVED',
  };
  it('未财审可驳回，财审后方可开票', () => {
    expect(canReviewReceivable(row, 'reject')).toBe(true);
    expect(canReviewReceivable(row, 'invoice')).toBe(false);
    const checked = { ...row, financeApproveTime: '2026-12-29 12:00:00' };
    expect(canReviewReceivable(checked, 'reject')).toBe(false);
    expect(canReviewReceivable(checked, 'invoice')).toBe(true);
    expect(canReviewReceivable({ ...checked, status: 'POSTED' }, 'financeRevoke')).toBe(false);
  });
  it('金额被裁剪、已冲销或已开票时拦截错误动作', () => {
    expect(canReviewReceivable({ ...row, totalAmount: undefined }, 'financeApprove')).toBe(false);
    expect(canReviewReceivable({ ...row, status: 'REVERSED' }, 'reject')).toBe(false);
    const issued = { ...row, invoiceNo: '0002', financeApproveTime: '2026-12-29 12:00:00' };
    expect(canReviewReceivable(issued, 'invoice')).toBe(false);
    expect(canReviewReceivable(issued, 'invoiceApprove')).toBe(true);
    expect(canReviewReceivable({ ...issued, invoiceApproveTime: '2026-12-29 13:00:00' }, 'invoiceClear')).toBe(false);
  });
  it('应收异常允许正负金额，需逐行说明原因，仅可被收款引用', () => {
    expect(config('receivableexpense').required).toContain('reason');
    expect(config('receivableexpense').signed).toBe(true);
    expect(config('receipt').originTypes).toContain('receivableexpense');
    expect(config('payout').originTypes).not.toContain('receivableexpense');
  });
  it('异常费与收款单支持凭据图片，预收仍为独立来源登记', () => {
    expect(config('receivableexpense').headers).toContain('imageFileId1');
    expect(config('receipt').headers).toContain('imageFileId2');
    expect(config('advance').headers).not.toContain('imageFileId1');
  });
});
