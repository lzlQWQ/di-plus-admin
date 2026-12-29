import { describe, expect, it, vi } from 'vitest';
import { holdAccess, validPieces, holdLineLabel } from '/@/api/business/order/finished-holds';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));

describe('生产订单成品预留', () => {
  const full = { hasPermission: () => true, canViewField: () => true, canEditField: () => true };

  it('按件比较可用数量，不经过浮点数转换', () => {
    expect(validPieces('9007199254740993', '9007199254740992.99')).toBe(false);
    expect(validPieces('8', '8.0000')).toBe(true);
    for (const invalid of ['0', '1.5', '-1', '2e2', '']) expect(validPieces(invalid, '100')).toBe(false);
  });

  it('预留和释放独立，新增缺少数量填写不影响原单释放', () => {
    expect(holdAccess({ ...full, canEditField: (_r, key) => key !== 'quantity' })).toEqual({ read: true, add: false, release: true });
    expect(holdAccess({ ...full, hasPermission: (key) => !key.endsWith('releaseFinished') })).toEqual({ read: true, add: true, release: false });
  });

  it('撤销来源权限后同时停止查询和操作，不拼接缺失字段或主键', () => {
    expect(holdAccess({ ...full, canViewField: (_r, key) => key !== 'sizeName' })).toEqual({ read: false, add: false, release: false });
    expect(holdLineLabel({ id: '999', color: '白', sizeName: 'M' }, 0)).toBe('第 1 行 · 白 · M');
  });
});
