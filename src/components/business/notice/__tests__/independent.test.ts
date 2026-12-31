import { beforeEach, describe, it, expect, vi } from 'vitest';
import { useAccess } from '../access';
import { allowed as stockAllowed } from '/@/api/business/stock/stock-api';
import type { Notice } from '/@/api/business/notice/notice-model';

const mocks = vi.hoisted(() => ({ post: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/lib/axios', () => ({ postRequest: mocks.post, putRequest: vi.fn(), getRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (op: string) => !mocks.denied.has(op),
    canEditField: (resource: string, key: string) => !mocks.denied.has(resource + '.write.' + key),
    canViewField: (resource: string, key: string) => !mocks.denied.has(resource + '.' + key),
  }),
}));

const entry: Notice = {
  id: '9007199254740993999', version: 2, warehouseId: '2', sourceId: '2', sourceType: 'stock', status: 'ALLOCATED',
  lines: [{ id: '13', demand: 'stock/9007199254740993998/0', quantity: '1' }],
};
beforeEach(() => mocks.denied.clear());

describe('独立领用的授权交集', () => {
  it.each(['fabric', 'accessory'] as const)('按 %s 原仓及其他出库的实际字段权限转出，不能复用生产转单权', (kind) => {
    const access = useAccess(kind);
    mocks.denied.add('supply:issue:add');
    mocks.denied.add('supply:issue:transfer');
    expect(access.allowed(entry, 'transfer')).toBe(true);
    for (const key of ['stock:otherout:query', 'stock:otherout:add', 'stockOtherout.warehouseId', 'stockOtherout.quantity',
      'stockOtheroutCreate.write.lines', 'stockOtheroutCreate.write.lotId', 'supplyInbound.available', 'supply:inbound:inventory']) {
      mocks.denied.add(key);
      expect(access.allowed(entry, 'transfer'), key).toBe(false);
      mocks.denied.delete(key);
    }
    expect(access.allowed({ ...entry, sourceId: '3' }, 'transfer')).toBe(false);
    expect(access.allowed({ ...entry, mpsId: '9' }, 'transfer')).toBe(false);
  });

  it('款号和仓库分别校验，撤销款号用料权限后只保留有权的库存来源', () => {
    const access = useAccess('fabric');
    expect(access.mayUseDemand('style')).toBe(true);
    mocks.denied.add('productItem.materials');
    expect(access.availableSources()).not.toContain('style');
    expect(access.mayUseDemand('stock')).toBe(true);
    mocks.denied.add('stockOtherout.available');
    expect(access.mayUseDemand('stock')).toBe(false);
    expect(access.allowed(entry, 'release')).toBe(true);
  });

  it('不允许用拆批、自动、强制发料或余料盘点改变独立领料的处理路径', () => {
    const access = useAccess('fabric');
    expect(access.allowed({ ...entry, status: 'DRAFT' }, 'split')).toBe(false);
    expect(access.allowed({ ...entry, status: 'APPROVED' }, 'autoIssue')).toBe(false);
    expect(access.allowed(entry, 'forceOut')).toBe(false);
    expect(access.allowed({ ...entry, status: 'TRANSFERRED', allocations: [{ lineId: '13', lotId: '1' }] }, 'countResidue')).toBe(false);
  });

  it('其他出库草稿保留审核与作废，通知转出的单据不可删除', () => {
    const row = { id: '123', version: 1, status: 'DRAFT', manualEditLocked: true };
    expect(stockAllowed('otherout', row, 'approve')).toBe(true);
    expect(stockAllowed('otherout', row, 'void')).toBe(true);
    expect(stockAllowed('otherout', row, 'delete')).toBe(false);
    expect(stockAllowed('otherout', { ...row, manualEditLocked: false }, 'delete')).toBe(true);
    expect(stockAllowed('otherout', { ...row, status: 'VOID' }, 'delete')).toBe(false);
    expect(stockAllowed('otherout', { ...row, status: 'APPROVED' }, 'unapprove')).toBe(true);
  });
});
