import { describe, it, expect, vi } from 'vitest';
import { printContent, bomColumns, reviewProduction } from '/@/api/business/order/production-files';
import { putRequest } from '/@/lib/axios';

vi.mock('/@/lib/axios', () => ({ putRequest: vi.fn() }));
const allow = () => true;
const user = { canViewField: allow, canEditField: allow, hasPermission: allow };
describe('生产订单文件', () => {
  it('批量下发只传所选主键和版本，不提交客户、工厂或审批状态', () => {
    reviewProduction('release', { id: '7', version: 3, partyName: '客户' }, [{ id: '8', version: 1, factoryName: '工厂' }]);
    expect(putRequest).toHaveBeenCalledWith('/admin/order/production-order/reviews/release', {
      id: '7',
      version: 3,
      others: [{ id: '8', version: 1 }],
    });
  });
  it('订单 BOM 仅面向有导入、来源和逐字段权限的用户', () => {
    expect(bomColumns(user)).toHaveLength(22);
    expect(bomColumns({ ...user, hasPermission: (p) => p !== 'material:category:query' })).toHaveLength(18);
    expect(bomColumns({ ...user, hasPermission: (p) => !p.endsWith(':import') })).toEqual([]);
    expect(bomColumns({ ...user, canViewField: (_, k) => k !== 'usageName' })).toEqual([]);
    expect(bomColumns({ ...user, canEditField: (_, k) => k !== 'price' }).map((v) => v.field)).not.toContain('price');
  });
  it('二维码只携带单号，打印不泄漏主键、价格及受限字段', () => {
    const order = {
      orderNo: 'PO-26',
      id: '8004',
      status: 'DRAFT',
      partyName: '客户私有',
      lines: [{ itemCode: '隐藏款', colorNameEn: 'Navy Blue', quantity: '5', price: '779' }],
    };
    const sheet = printContent(order, (_, k) => !['partyId', 'itemId'].includes(k));
    expect(sheet?.number).toBe('PO-26');
    expect(sheet?.rows[0]).toContain('5');
    expect(sheet?.rows[0]).toContain('Navy Blue');
    expect(JSON.stringify(printContent(order, (_, k) => k !== 'colorNameEn'))).not.toContain('Navy Blue');
    expect(JSON.stringify(sheet)).not.toMatch(/8004|779|隐藏款|客户私有/);
    expect(printContent(order, (_, k) => k !== 'lines')?.rows).toEqual([]);
    expect(printContent(order, (_, k) => k !== 'orderNo')).toBeUndefined();
  });
});
