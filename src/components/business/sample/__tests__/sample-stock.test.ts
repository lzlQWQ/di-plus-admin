import { describe, expect, it, vi } from 'vitest';
import { getRequest, postRequest } from '/@/lib/axios';
import { postStock, stockAccess, stockPage } from '/@/api/business/sample/sample-stock-api';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn() }));

const grants = { hasPermission: () => true, canViewField: () => true, canEditField: () => true };

describe('样品订单逐件专仓', () => {
  it('查询、操作和写入仓库分别核验', () => {
    expect(stockAccess(grants)).toBe(true);
    expect(stockAccess({ ...grants, hasPermission: (key) => key !== 'sample:loan:query' })).toBe(false);
    expect(stockAccess({ ...grants, canViewField: (r, k) => r !== 'sampleOrder' || k !== 'pieceCode' })).toBe(false);
    expect(stockAccess({ ...grants, canViewField: (r, k) => r !== 'basicWarehouse' || k !== 'type' })).toBe(false);
    const readOnly = { ...grants, canEditField: () => false };
    expect(stockAccess(readOnly)).toBe(true);
    expect(stockAccess(readOnly, 'stockIn')).toBe(false);
    const hidden = { ...grants, canViewField: (_r: string, k: string) => k !== 'stockBalance' };
    expect(stockAccess(hidden)).toBe(true);
    expect(stockAccess(hidden, 'stockOut')).toBe(false);
    expect(stockAccess({ ...grants, hasPermission: (key) => key !== 'sample:order:stockReverse' }, 'stockReverse')).toBe(false);
  });

  it('保留逐件码和长主键，普通过账不附带冲销键', () => {
    const source = '9007199254740993';
    const label = '0001-1-1';
    const request = { sourceId: source, version: 8, warehouseId: '21', pieceCode: label };
    postStock('stockIn', source, 8, label, '21', '91');
    expect(postRequest).toHaveBeenLastCalledWith('/admin/sample/order/stock/receipts', request);
    postStock('stockOut', source, 8, label, '21');
    expect(postRequest).toHaveBeenLastCalledWith('/admin/sample/order/stock/issues', request);
    expect(() => postStock('stockReverse', source, 8, label, '21')).toThrow('请选择原流水');
    postStock('stockReverse', source, 8, label, '21', '91');
    expect(postRequest).toHaveBeenLastCalledWith('/admin/sample/order/stock/reversals', { ...request, eventId: '91' });
    expect(postRequest).toHaveBeenCalledTimes(3);
  });

  it('当前状态与历史查询保留原单、筛选及分页', () => {
    const query = { sourceId: '7', currentOnly: true, pageNum: 2, pageSize: 20, pieceCode: '0001-1-1', warehouseId: '21' };
    stockPage(query);
    expect(getRequest).toHaveBeenCalledWith('/admin/sample/order/stock/page', query);
    stockPage({ ...query, currentOnly: false });
    expect(getRequest).toHaveBeenLastCalledWith('/admin/sample/order/stock/page', { ...query, currentOnly: false });
  });
});
