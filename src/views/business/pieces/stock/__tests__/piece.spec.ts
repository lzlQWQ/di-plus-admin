import { describe, it, expect, vi } from 'vitest';
import { display, kinds, permittedAction, pieceAccess, required } from '/@/constants/business/pieces/stock/stock-const';

vi.mock('/@/components/business/partner/reference', () => ({ canReference: () => false }));
describe('工票专账', () => {
  it('十类建单分别限制仓库、原单、委外加工厂与调整原因', () => {
    expect(Object.keys(kinds)).toHaveLength(10);
    expect(required('semiTransfer')).toContain('targetWarehouseId');
    expect(required('cutTransfer')).toContain('targetWarehouseId');
    expect(required('cutReturn')).toContain('sourceId');
    expect(required('cutIssue')).toContain('factoryId');
    expect(required('semiAdjust')).toContain('remark');
    expect(required('semiIn')).not.toContain('targetWarehouseId');
  });
  it('已冲销、作废和重复过账禁止推进', () => {
    expect(permittedAction('post', 'APPROVED')).toBe(true);
    expect(permittedAction('post', 'POSTED')).toBe(false);
    expect(permittedAction('reverse', 'POSTED')).toBe(true);
    expect(permittedAction('reverse', 'REVERSED')).toBe(false);
    expect(permittedAction('approve', 'VOID')).toBe(false);
  });
  it('显示来源标签不显示长主键，零件数不丢失', () => {
    expect(display({ warehouseId: '999999999999999998' }, 'warehouseId')).toBe('—');
    expect(display({ ticketNo: 'TC0001' }, 'ticketId')).toBe('TC0001');
    expect(display({ available: 0 }, 'available')).toBe('0');
    expect(display({ deltaQty: -4 }, 'deltaQty')).toBe('-4');
  });
  it('独立授权、关联来源撤权与编辑隔离', () => {
    const deny = new Set<string>();
    const { can, view, write } = pieceAccess({
      permissionsReady: true,
      hasPermission: (key: string) => !deny.has(key),
      canEditField: (resource: string) => resource === 'pieceStockCreate',
      canViewField: (_resource: string, key: string) => !deny.has(key),
    });
    expect(write('quantity', true)).toBe(true);
    expect(write('quantity', false)).toBe(false);
    expect(view('factoryId')).toBe(false);
    deny.add('ticketNo');
    expect(view('ticketId')).toBe(false);
    deny.add('pieces:stock:post');
    expect(can('post')).toBe(false);
    expect(can('reverse')).toBe(true);
    deny.add('basic:warehouse:query');
    expect(can('query')).toBe(false);
  });
});
