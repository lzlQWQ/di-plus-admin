import { beforeEach, describe, expect, it, vi } from 'vitest';
import { finishedLotApi } from '/@/api/business/stock/finished-lot-api';
import { allowed } from '/@/api/business/stock/stock-api';
import { canCreateStock } from '/@/components/business/stock/document-permissions';

const access = vi.hoisted(() => ({ denied: new Set<string>(), get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: access.get, putRequest: access.put, postRequest: access.post }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !access.denied.has(key),
    canViewField: (resource: string, key: string) => !access.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !access.denied.has(resource + '.' + key),
  }),
}));

describe('成品批次管理', () => {
  const lots = [
    { id: '901234567891234567', batch: 'A-1', revision: '1', eventMark: '2' },
    { id: '2', batch: 'A-2', revision: '0', eventMark: '8' },
  ];
  beforeEach(() => access.denied.clear());
  it('SKC 下钻保持条件和长整型分组键，来源追溯使用原批次', () => {
    const query = { pageNum: 1, pageSize: 20, keyword: '蓝', warehouseId: '10' };
    finishedLotApi.skc(query);
    finishedLotApi.lots({ ...query, groupKey: lots[0].id });
    finishedLotApi.trace(lots[0].id);
    expect(access.get).toHaveBeenCalledWith('/admin/stock/finished/skc', query);
    expect(access.get).toHaveBeenCalledWith('/admin/stock/finished/skc/lots', { ...query, groupKey: lots[0].id });
    expect(access.get).toHaveBeenCalledWith('/admin/stock/finished/trace', { lotId: lots[0].id });
  });
  it('保留改批及合并确认版本，不提交数量或过账标识', () => {
    finishedLotApi.snapshots(lots.map((lot) => lot.id));
    finishedLotApi.rebatch(lots, 'A-3');
    finishedLotApi.merge(lots, lots[0].id);
    expect(access.get).toHaveBeenCalledWith('/admin/stock/finished/snapshots', { ids: lots[0].id + ',2' });
    expect(access.put).toHaveBeenCalledWith('/admin/stock/finished/batches', { lots, newBatch: 'A-3' });
    expect(access.post).toHaveBeenCalledWith('/admin/stock/finished/merges', { lots, targetId: lots[0].id });
  });
  it('合并单只能作废，审批与过账按调整单独立授权', () => {
    const row = { id: '1', status: 'DRAFT', version: 1, manualEditLocked: true };
    expect(allowed('adjust', row, 'delete')).toBe(false);
    expect(allowed('adjust', row, 'approve')).toBe(true);
    expect(allowed('adjust', row, 'void')).toBe(true);
    expect(canCreateStock('adjust')).toBe(true);
    access.denied.add('stockAdjustCreate.quantity');
    access.denied.add('stock:adjust:post');
    expect(canCreateStock('adjust')).toBe(false);
    expect(allowed('adjust', { ...row, status: 'APPROVED' }, 'post')).toBe(false);
  });
});
