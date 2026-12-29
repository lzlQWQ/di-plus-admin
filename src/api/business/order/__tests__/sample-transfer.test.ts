import { describe, expect, it, vi } from 'vitest';
import { postRequest } from '/@/lib/axios';
import { canTransferSample, transferSampleOrder } from '/@/api/business/order/order-api';

vi.mock('/@/lib/axios', () => ({ postRequest: vi.fn() }));

const all = { hasPermission: () => true, canViewField: () => true, canEditField: () => true };

describe('按样单创建生产订单', () => {
  it('来源、客户、款色、目标明细及转单权限缺一不可', () => {
    expect(canTransferSample(all)).toBe(true);
    for (const denied of ['sample:order:transferProduction', 'order:productionorder:add', 'customer:archive:query']) {
      expect(canTransferSample({ ...all, hasPermission: (key) => key !== denied })).toBe(false);
    }
    for (const denied of ['sampleOrder.quantity', 'sampleOrder.customerId', 'productItem.colors', 'productionOrderLine.quantity']) {
      expect(canTransferSample({ ...all, canViewField: (resource, key) => resource + '.' + key !== denied })).toBe(false);
    }
    expect(canTransferSample({ ...all, canEditField: (resource, key) => resource !== 'productionOrderCreate' || key !== 'partyId' })).toBe(false);
  });

  it('提交保留样单长主键、零版本、原受控正文及页面动作', async () => {
    const origin = { sampleOrderId: '90071992547409931', sampleOrderVersion: 0 };
    const data = { partyId: '7', lines: [{ itemId: '5', color: '蓝', sizeName: 'S', quantity: '50' }] };
    await transferSampleOrder(origin, data, { params: { pageActions: 'create' } });
    expect(postRequest).toHaveBeenCalledWith('/admin/order/production-order/sample-transfers', data, {
      params: { pageActions: 'create', ...origin },
    });
  });
});
