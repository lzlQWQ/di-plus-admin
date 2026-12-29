import { describe, expect, it, vi } from 'vitest';
import { financeApi } from '/@/api/business/finance/finance-api';

const request = vi.hoisted(() => ({ postRequest: vi.fn(), putRequest: vi.fn(), getRequest: vi.fn() }));
vi.mock('/@/lib/axios', () => request);

describe('应付单据复核', () => {
  it('原单版本、调价与发票金额不得丢失精度', () => {
    const details = { id: '9007199254740993', version: 3, lines: [{ id: '9007199254741999', amount: '123456789012.34' }] };
    financeApi('payablestatement').review('price', details);
    expect(request.putRequest).toHaveBeenCalledWith('/admin/finance/payablestatement/reviews/price', details);
    const invoice = { id: details.id, version: 4, invoiceNo: '001', invoiceAmount: '123456789012.34' };
    financeApi('payout').review('invoice', invoice);
    expect(request.putRequest).toHaveBeenCalledWith('/admin/finance/payout/reviews/invoice', invoice);
  });

  it('工厂拆单独立建单，采购申请只传单据版本和到期日', () => {
    const lines = [
      { sourceId: '100', sourceVersion: 1 },
      { sourceId: '101', sourceVersion: 2 },
    ];
    financeApi('prepayment').review('factoryBatch', { lines });
    expect(request.postRequest).toHaveBeenCalledWith('/admin/finance/prepayment/reviews/factoryBatch', { lines });
    const body = { items: [{ id: '200', version: 3 }], dueDate: '2026-12-31' };
    financeApi('prepayment').review('purchaseRequest', body);
    expect(request.putRequest).toHaveBeenCalledWith('/admin/finance/prepayment/reviews/purchaseRequest', body);
  });
});
