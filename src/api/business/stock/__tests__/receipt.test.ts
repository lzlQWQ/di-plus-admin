import { beforeEach, describe, expect, it, vi } from 'vitest';
import { allowed, canWrite, receiptRecords, reviewReceipt } from '/@/api/business/stock/stock-api';
import { postRequest } from '/@/lib/axios';

const denied = vi.hoisted(() => new Set<string>());
vi.mock('/@/lib/axios', () => ({ postRequest: vi.fn(), getRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (p: string) => !denied.has(p),
    canEditField: (r: string, f: string) => !denied.has(r + '.' + f),
    canViewField: (r: string, f: string) => !denied.has(r + '.' + f),
  }),
}));

describe('成品入库', () => {
  const row = { id: '9007199254740999', version: 3, status: 'POSTED', financeApproved: 'false', price: '2.3' };
  beforeEach(() => {
    denied.clear();
    vi.clearAllMocks();
  });
  it('整批按版本，仅传主键和版本，拒绝重复、混合状态及越级', () => {
    expect(receiptRecords([row], 'financeApprove')).toEqual([{ id: row.id, version: 3 }]);
    expect(receiptRecords([row, row], 'financeApprove')).toEqual([]);
    expect(receiptRecords([row, { ...row, id: '41', status: 'DRAFT' }], 'financeApprove')).toEqual([]);
    expect(receiptRecords([row], 'financeReverse')).toEqual([]);
  });
  it.each(['selfin', 'buyin', 'processin'] as const)('分离 %s 财审路由', async (kind) => {
    const records = receiptRecords([row], 'financeApprove');
    await reviewReceipt(kind, 'financeApprove', records);
    expect(postRequest).toHaveBeenCalledWith('/admin/' + (kind === 'selfin' ? 'stock' : 'cooperation') + '/' + kind + '/reviews/financeApprove', { records });
  });
  it('财审保护冲销，凭图审核和退厂改价分别授权', () => {
    expect(allowed('selfin', { ...row, financeApproved: 'true' }, 'reverse')).toBe(false);
    denied.add('stock:selfin:proofApprove');
    expect(allowed('selfin', { ...row, status: 'DRAFT', receiptImage: '38' }, 'approve')).toBe(false);
    expect(canWrite('factoryreject', 'price', true)).toBe(true);
    denied.add('stock:factoryreject:price');
    expect(canWrite('factoryreject', 'price', true)).toBe(false);
  });
});
