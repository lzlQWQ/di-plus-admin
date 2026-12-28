import { describe, expect, it, vi } from 'vitest';
import { access, blockedReason, updates, queryFor, type Access, type ProgressQuery, type ProgressRow } from '../progress-model';
import { progressApi } from '../progress-api';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/lib/axios', () => api);
const mock = (...denied: string[]): Access => ({
  permissionsReady: true,
  hasPermission: (p) => !denied.includes(p),
  canViewField: (r, k) => !denied.includes(r + '.' + k),
  canEditField: (r, k) => !denied.includes('edit:' + r + '.' + k),
});
const row: ProgressRow = {
  id: '879999999999999005',
  orderId: '879999999999999004',
  version: 0,
  revision: 0,
  reviewed: false,
  canOperate: true,
  remark1: 'A',
  remark2: 'B',
  accessoryFlag: false,
};
const base = { id: row.id, version: 0, revision: 0 };
describe('采购明细进度权限和查询', () => {
  it('等待授权装载，不根据管理员身份猜字段', () => {
    const user = mock();
    user.permissionsReady = false;
    expect(access(user).can('history')).toBe(false);
    expect(access(user).view('orderNo')).toBe(false);
    expect(access(mock('order:purchaseprogress:query')).allowed()).toBe(false);
  });
  it('报表只读权限不能替代采购和来源查询', () => {
    const p = access(mock('fabricPurchase.lines', 'material:accessory:query'));
    expect(p.allowed()).toBe(false);
    expect(p.authorized('review')).toBe(false);
    expect(access(mock('partnerSupplier.name')).view('supplierName')).toBe(false);
    expect(access(mock('productionOrderLine.itemId')).view('shares')).toBe(false);
  });
  it('仅选面料时不继承辅料的字段授权', () => {
    const user = mock('fabricPurchaseLine.demandShares', 'fabricPurchaseLine.stockInQty');
    expect(access(user, () => false).view('shares')).toBe(false);
    expect(access(user, () => false).view('pendingQty')).toBe(false);
    expect(access(user, () => true).view('pendingQty')).toBe(true);
  });
  it('追溯独立校验分组和每一列', () => {
    expect(access(mock('purchaseProgress.traces')).trace('number')).toBe(false);
    expect(access(mock('purchaseTrace.number')).trace('number')).toBe(false);
    expect(access(mock('purchaseTrace.number')).trace('batch')).toBe(true);
  });
  it('移除已撤权的筛选、表头排序和不支持过滤的字段，保留 false', () => {
    const input: ProgressQuery = {
      pageNum: 1,
      pageSize: 20,
      orderId: row.orderId,
      reviewed: false,
      pending: true,
      overdue: true,
      dateStart: '2026-01-01',
      dateEnd: '2026-03-01',
      keyword: ' AB ',
      headerSort: { field: 'remark1', asc: false },
      headerFilters: ['remark1', 'reviewed', 'action', 'unknown', 'itemName'].map((field) => ({ field, value: 'a' })),
    };
    const result = queryFor(input, access(mock('purchaseProgress.remark1', 'purchaseProgress.dueDate', 'purchaseProgress.pendingQty')));
    expect(result).toEqual({
      pageNum: 1,
      pageSize: 20,
      orderId: row.orderId,
      reviewed: false,
      keyword: 'AB',
      headerFilters: [{ field: 'itemName', value: 'a' }],
    });
    input.headerFilters![4].value = 'changed';
    expect(result.headerFilters?.[0].value).toBe('a');
  });
  it('按类别限制原采购单扩展条件', () => {
    const q = { pageNum: 1, pageSize: 20, extensionFilter: '{"ip":["1"]}' };
    expect(queryFor(q, access(mock())).extensionFilter).toBeUndefined();
    expect(queryFor({ ...q, accessoryFlag: false }, access(mock())).extensionFilter).toBe(q.extensionFilter);
    expect(queryFor({ ...q, accessoryFlag: true }, access(mock('accessoryPurchase.status'))).extensionFilter).toBeUndefined();
  });
});
describe('跟进与复核', () => {
  const rights = access(mock());
  it('不可从只读本人关联或缺失版本的明细发起变更', () => {
    for (const change of [
      { canOperate: false },
      { canOperate: undefined },
      { revision: undefined },
      { version: undefined },
      { reviewed: undefined },
    ]) {
      expect(updates('review', [row, { ...row, id: '2', ...change }], rights)).toEqual([]);
    }
  });
  it('复核、撤销复核、跟进和历史分别授权', () => {
    for (const op of ['review', 'unreview', 'remark'] as const) {
      expect(access(mock('order:purchaseprogress:' + op)).authorized(op)).toBe(false);
      expect(access(mock('purchaseProgress.reviewed')).authorized(op)).toBe(false);
    }
    expect(access(mock('order:purchaseprogress:history')).can('history')).toBe(false);
    expect(access(mock('order:purchaseprogress:history')).authorized('review')).toBe(true);
  });
  it('复核按批复核状态，不能混选或重复，复核不夹带草稿', () => {
    const done = { ...row, id: '2', reviewed: true };
    expect(updates('review', [row], rights, { [row.id]: { remark2: 'changed' } })).toEqual([base]);
    expect(updates('review', [row, done], rights)).toEqual([]);
    expect(updates('review', [row, row], rights)).toEqual([]);
    expect(updates('unreview', [done], rights)).toEqual([{ ...base, id: '2' }]);
    expect(updates('remark', [done], rights, { 2: { remark1: 'changed' } })).toEqual([]);
  });
  it('双版本按行提交，缺失列、未变化列和无权列不提交，可显式清空', () => {
    const data = updates(
      'remark',
      [row, { ...row, id: '2' }, { ...row, id: '3', revision: 7, version: 5 }],
      access(mock('purchaseProgress.remark4', 'edit:purchaseProgress.remark5')),
      { [row.id]: { remark1: '', remark2: 'B', remark4: 'secret', remark5: 'blocked' }, 2: { remark2: 'B' }, 3: { remark3: 'new' } }
    );
    expect(data).toEqual([
      { ...base, remark1: '' },
      { id: '3', revision: 7, version: 5, remark3: 'new' },
    ]);
  });
  it('批量上限 100 行，每格不超过 500 字', () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ ...row, id: String(i + 1) }));
    expect(blockedReason('review', rows, rights)).toContain('100');
    expect(updates('review', rows.slice(0, 100), rights)).toHaveLength(100);
    expect(updates('remark', [row], rights, { [row.id]: { remark1: 'x'.repeat(501) } })).toEqual([]);
    expect(updates('remark', [row], rights, { [row.id]: { remark1: 'x'.repeat(500) } })).toHaveLength(1);
  });
  it('详情、历史、按查询导出和三项写入使用约定路径及载荷', () => {
    const root = '/admin/order/purchase-progress';
    const query = { pageNum: 1, pageSize: 20, accessoryFlag: false };
    progressApi.page(query);
    progressApi.detail(row.id);
    progressApi.history(row.id);
    progressApi.exportExcel(query);
    expect(api.getRequest.mock.calls).toEqual([[root + '/page', query], [root + '/' + row.id], [root + '/' + row.id + '/history']]);
    expect(api.getDownload).toHaveBeenCalledWith(root + '/exports', query);
    for (const op of ['review', 'unreview', 'remark'] as const) {
      progressApi[op]([base]);
      expect(api.postRequest).toHaveBeenCalledWith(root + '/' + op, { rows: [base] });
    }
  });
});
it('依次检查派生列所需的基础列权限，同时裁剪筛选与表头排序', () => {
  for (const [field, required] of [
    ['delayDays', 'lastReceiptDate'],
    ['pendingQty', 'stockInQty'],
    ['netQty', 'returnedQty'],
    ['transitQty', 'quantity'],
    ['qualifiedQty', 'rejectedQty'],
  ]) {
    const rights = access(mock('purchaseProgress.' + required));
    expect(rights.view(field)).toBe(false);
    expect(queryFor({ pageNum: 1, pageSize: 20, headerSort: { field, asc: true } }, rights).headerSort).toBeUndefined();
  }
  const options = queryFor({ pageNum: 1, pageSize: 20, pending: true, overdue: true }, access(mock('purchaseProgress.stockInQty')));
  expect(options.pending).toBeUndefined();
  expect(options.overdue).toBeUndefined();
});
