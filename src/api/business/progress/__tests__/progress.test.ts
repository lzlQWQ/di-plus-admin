import { describe, expect, it, vi } from 'vitest';
import { access, blockedReason, updates, queryFor, type Access, type ProgressQuery, type ProgressRow } from '../progress-model';
import { progressApi } from '../progress-api';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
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
  it('关行只传结案说明，撤销只传主键及版本，已关行不能登记或再关', () => {
    const rights = access(mock());
    const body = { lineCloseReason: ' 余量不再到货 ', replyPoints: '1' };
    expect(updates('closeLine', [row], rights, undefined, body)).toEqual([{ ...base, lineCloseReason: '余量不再到货' }]);
    expect(updates('reopenLine', [row], rights)).toEqual([]);
    const closed = { ...row, lineClosedAt: '2026-12-29 12:00:00' };
    expect(updates('closeLine', [closed], rights)).toEqual([]);
    expect(updates('reopenLine', [closed], rights, undefined, body)).toEqual([base]);
    expect(updates('reopenLine', [closed], access(mock('edit:purchaseProgress.lineCloseReason')))).toEqual([]);
    expect(updates('reply', [closed], rights, undefined, { replyOverDays: 2 })).toEqual([]);
  });
  it('超时登记保留零扣分和双版本，催复与撤销不夹带超时字段', () => {
    const rights = access(mock());
    const reply = { replyOverDays: 2, replyPoints: '0', replyReason: '联系未果' };
    expect(updates('reply', [row], rights, undefined, reply)).toEqual([{ ...base, ...reply }]);
    expect(updates('reply', [row], rights, undefined, { ...reply, replyPoints: '0.00001' })).toEqual([]);
    expect(updates('remind', [row], rights)).toEqual([]);
    const registered = { ...row, replyRegisteredAt: '2026-12-29 12:00:00' };
    expect(updates('reply', [registered], rights, undefined, reply)).toEqual([]);
    expect(updates('remind', [registered], rights, undefined, reply)).toEqual([base]);
    expect(updates('cancelReply', [registered], rights, undefined, reply)).toEqual([base]);
    expect(updates('cancelReply', [registered], access(mock('edit:purchaseProgress.replyPoints')))).toEqual([]);
    expect(updates('remind', [registered], access(mock('order:purchaseprogress:remind')))).toEqual([]);
  });
  it('超时登记和行结案按采购类别查仓库，催复另验经办人，混选不能互借', () => {
    const user = mock('fabricPurchase.warehouse', 'accessoryPurchase.ownerId');
    const rights = access(user);
    const other: ProgressRow = { ...row, id: '2', accessoryFlag: true };
    const reply = { replyOverDays: 2 };
    for (const op of ['reply', 'cancelReply', 'remind', 'closeLine', 'reopenLine'] as const) {
      expect(access(user, () => false).authorized(op)).toBe(false);
    }
    expect(rights.authorized('reply')).toBe(true);
    expect(rights.authorized('remind')).toBe(false);
    expect(rights.authorized('review')).toBe(true);
    expect(updates('reply', [row, other], rights, undefined, reply)).toEqual([]);
    expect(updates('reply', [other], rights, undefined, reply)).toEqual([{ ...base, id: '2', replyOverDays: 2 }]);
    const registered = { ...other, replyRegisteredAt: '2026-12-29 12:00:00' };
    expect(updates('cancelReply', [registered], rights)).toEqual([{ ...base, id: '2' }]);
    expect(updates('remind', [registered], rights)).toEqual([]);
    expect(updates('remind', [registered], access(mock('fabricPurchase.ownerId')))).toEqual([{ ...base, id: '2' }]);
    expect(updates('review', [row], rights)).toEqual([base]);
  });
  it('复核及采购行结案限制跟进，已结案的未复核行仍可撤销登记', () => {
    const rights = access(mock());
    const closed = { ...row, replyRegisteredAt: '2026-12-29', lineClosedAt: '2026-12-30' };
    expect(updates('remind', [closed], rights)).toEqual([]);
    expect(updates('cancelReply', [closed], rights)).toEqual([base]);
    for (const op of ['reply', 'cancelReply', 'remind', 'closeLine', 'reopenLine'] as const) {
      expect(updates(op, [{ ...closed, reviewed: true }], rights, undefined, { replyOverDays: 2 })).toEqual([]);
    }
  });
  it('采购来源导出分类型授权，合并范围不借单类导出权', () => {
    const user = mock('order:accessorypurchase:export');
    expect(access(user).can('export')).toBe(false);
    expect(access(user, () => true).can('export')).toBe(false);
    expect(access(user, () => false).can('export')).toBe(true);
    expect(access(mock('order:purchaseprogress:export')).can('export')).toBe(false);
  });
  it('独立备注以真实采购行和订单主键提交，不复用采购跟进接口', () => {
    const body = { id: row.id, orderId: row.orderId!, version: 0, extensions: { ext_test: ['本周送货'] } };
    progressApi.saveNote(body);
    expect(api.putRequest).toHaveBeenCalledWith('/admin/order/purchase-progress/notes', body);
  });
  it('采购动态列只能在单一可见来源排序，合并视图、失去列权限和无权类别均不可带出', () => {
    const query = { pageNum: 1, pageSize: 20, accessoryFlag: false, headerSort: { field: 'sample', asc: false } };
    const sorted = queryFor(query, access(mock()), ['sample']);
    expect(sorted).toMatchObject({ sourceSort: 'sample', sourceAsc: false });
    expect(sorted.headerSort).toBeUndefined();
    expect(queryFor({ ...query, accessoryFlag: undefined }, access(mock()), ['sample']).sourceSort).toBeUndefined();
    expect(queryFor(sorted, access(mock()), []).sourceSort).toBeUndefined();
    expect(queryFor(query, access(mock('fabricPurchase.lines')), ['sample']).sourceSort).toBeUndefined();
  });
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
