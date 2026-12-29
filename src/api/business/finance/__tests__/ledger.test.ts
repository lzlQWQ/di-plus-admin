import { expect, it, vi, beforeEach } from 'vitest';
import {
  drilldown,
  formatLedger,
  ledgerAccess,
  ledgerColumns,
  periodIssue,
  requestFor,
  rowKey,
  type LedgerQuery,
  type LedgerRow,
} from '../ledger-model';
import { ledgerApi } from '../ledger-api';
import { getRequest, getDownload } from '/@/lib/axios';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: vi.fn() }));
const denied = new Set<string>();
const rights = ledgerAccess({
  permissionsReady: true,
  hasPermission: (key) => !denied.has(key),
  canViewField: (r, k) => !denied.has(r + '.' + k),
});
const input: LedgerQuery = {
  pageNum: 3,
  pageSize: 20,
  view: 'QUARTER',
  startDate: '2025-11-19',
  endDate: '2026-03-17',
  zeroHidden: true,
  headerFilters: [{ field: 'opening', value: '100' }],
  headerSort: { field: 'closing', asc: false },
};

it('核算时点仅传给未结构成，保留秒和记录授权', () => {
  const openAsOf = '2026-03-18 13:12:11';
  expect(requestFor({ ...input, view: 'OPEN', openAsOf }, rights)?.openAsOf).toBe(openAsOf);
  expect(requestFor({ ...input, openAsOf }, rights)?.openAsOf).toBeUndefined();
  expect(requestFor({ ...input, view: 'OPEN', openAsOf: '2025-11-18 23:59:59' }, rights)).toBeUndefined();
  denied.add('financeLedger.settledAmount');
  expect(requestFor({ ...input, view: 'OPEN', openAsOf }, rights)).toBeUndefined();
});

it('单据、未结和季节分开授权，不能将其他汇总直接下钻为整个账户', () => {
  expect(ledgerColumns('DOCUMENT', rights).map((c) => c.dataIndex)).toContain('number');
  expect(ledgerColumns('SEASON', rights).map((c) => c.dataIndex)).toContain('season');
  expect(ledgerColumns('OPEN', rights).map((c) => c.dataIndex)).toEqual(expect.arrayContaining(['net', 'settledAmount', 'unsettledAmount']));
  expect(requestFor({ ...input, view: 'OPEN', kind: 'receipt' }, rights)).toBeUndefined();
  expect(requestFor({ ...input, view: 'SEASON', zeroHidden: true }, rights)?.zeroHidden).toBe(true);
  expect(drilldown(row, { ...input, view: 'SEASON' }, rights)).toBeUndefined();
  denied.add('productItem.seasonId');
  denied.add('financeLedger.unsettledAmount');
  expect(rights.allowed('SEASON')).toBe(false);
  expect(rights.allowed('OPEN')).toBe(false);
  expect(rights.allowed('QUARTER')).toBe(true);
});
const row: LedgerRow = {
  id: '9007199254741912',
  quarter: '2025-Q4',
  partnerId: '9007199254741911',
  partnerType: 'CUSTOMER',
  payable: false,
  currencyCode: 'USD',
};
beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
});

it('按同方向同往来同币种并按首尾季度截断，不带汇总金额条件', () => {
  expect(drilldown(row, input, rights)).toEqual({
    view: 'DETAIL',
    pageNum: 1,
    pageSize: 20,
    startDate: '2025-11-19',
    endDate: '2025-12-31',
    partnerId: row.partnerId,
    partnerType: 'CUSTOMER',
    payable: false,
    currencyCode: 'USD',
  });
  const next = { ...row, quarter: '2026-Q1' };
  expect(rowKey(next)).not.toEqual(rowKey(row));
  expect(drilldown(next, input, rights)).toMatchObject({ startDate: '2026-01-01', endDate: '2026-03-17' });
  expect(drilldown({ ...row, quarter: '2026-Q4' }, input, rights)).toBeUndefined();
  expect(drilldown({ ...row, quarter: '2025-Q0' }, input, rights)).toBeUndefined();
});

it('发生额只钻取同一种原单，余额表保留已选的来源类型', () => {
  const activity: LedgerQuery = { ...input, view: 'ACTIVITY' };
  expect(drilldown(row, activity, rights)).toBeUndefined();
  expect(drilldown({ ...row, kind: 'advance' }, activity, rights)).toMatchObject({ kind: 'advance', endDate: input.endDate });
  expect(drilldown(row, { ...input, view: 'BALANCE', kind: 'receipt' }, rights)).toMatchObject({ kind: 'receipt' });
  denied.add('financeLedger.partnerId');
  expect(drilldown({ ...row, kind: 'advance' }, activity, rights)).toBeUndefined();
  expect(requestFor({ ...activity, partnerId: row.partnerId, partnerType: 'CUSTOMER' }, rights)).toBeUndefined();
});
it('取数、导出和来源字段分别核对，撤权后不能借用上一次的查询条件', () => {
  const detail: LedgerQuery = { ...input, view: 'DETAIL', kind: 'advance', extensionFilter: '{"ext_note":["A"]}' };
  expect(requestFor(detail, rights)?.extensionFilter).toEqual(detail.extensionFilter);
  expect(requestFor({ ...detail, kind: undefined }, rights)).toBeUndefined();
  expect(requestFor({ ...detail, view: 'ACTIVITY' }, rights)).toBeUndefined();
  denied.add('finance:advance:export');
  expect(rights.canExport('DETAIL', 'advance')).toBe(false);
  expect(rights.detail('advance')).toBe(true);
  denied.add('financeAdvance.number');
  expect(rights.detail('advance')).toBe(false);
  expect(requestFor(detail, rights)).toBeUndefined();
  denied.add('financeAdvance.lines');
  expect(rights.source('advance')).toBe(false);
  expect(requestFor({ ...detail, extensionFilter: undefined }, rights)).toBeUndefined();
  denied.add('financeLedger.quarter');
  expect(ledgerColumns('QUARTER', rights)).toEqual([]);
  denied.add('finance:ledger:query');
  expect(rights.canExport('BALANCE')).toBe(false);
  expect(requestFor(input, rights)).toBeUndefined();
});
it('动态排序只接受明细当前原单，换单、汇总和撤权均移除来源排序', () => {
  const detail: LedgerQuery = { ...input, view: 'DETAIL', kind: 'advance', headerSort: { field: 'ext_7', asc: false } };
  const columns = [{ dataIndex: 'ext_7', headerFilterGroup: 'financeAdvance' }];
  expect(requestFor(detail, rights, columns)).toMatchObject({ sourceSort: 'ext_7', sourceAsc: false });
  expect(requestFor(detail, rights, columns)?.headerSort).toBeUndefined();
  expect(requestFor({ ...detail, kind: 'receipt' }, rights, columns)?.sourceSort).toBeUndefined();
  expect(requestFor({ ...detail, view: 'QUARTER' }, rights, columns)?.sourceSort).toBeUndefined();
  denied.add('financeAdvance.number');
  expect(requestFor(detail, rights, columns)?.sourceSort).toBeUndefined();
});
it('应付来源的导出权不能让应收或客户的导出入口可用', () => {
  for (const kind of ['receivableopening', 'receivableadjust', 'receivableexpense', 'advance', 'receipt', 'receivablestatement']) {
    denied.add('finance:' + kind + ':export');
  }
  expect(rights.canExport('BALANCE', undefined, true)).toBe(true);
  expect(rights.canExport('BALANCE', undefined, false)).toBe(false);
  expect(rights.canExport('QUARTER', undefined, undefined, 'CUSTOMER')).toBe(false);
});
it('仅真实记账流水接受备注查询，汇总及季度自动丢弃行条件', () => {
  const record = { ...input, headerSort: undefined, noteFilter: '{"ext_7":["A"]}', noteSort: 'ext_7', noteAsc: false };
  expect(requestFor({ ...record, view: 'DETAIL' }, rights)).toMatchObject({ noteFilter: record.noteFilter, noteSort: 'ext_7', noteAsc: false });
  expect(requestFor(record, rights)?.noteSort).toBeUndefined();
  expect(requestFor(record, rights)?.noteFilter).toBeUndefined();
});
it('从授权列恢复表头查询，去除无权的期末筛选和排序', () => {
  denied.add('financeLedger.closing');
  const query = requestFor(input, rights);
  expect(query?.headerSort).toBeUndefined();
  expect(query?.zeroHidden).toBeUndefined();
  expect(query?.headerFilters).toEqual(input.headerFilters);
  expect(ledgerColumns('BALANCE', rights).map((c) => c.dataIndex)).not.toContain('closing');
  expect(ledgerColumns('ACTIVITY', rights).map((c) => c.dataIndex)).not.toContain('opening');
  expect(ledgerColumns('DETAIL', rights).map((c) => c.dataIndex)).not.toContain('entries');
  expect(ledgerColumns('DETAIL', rights).map((c) => c.dataIndex)).not.toContain('partnerId');
});
it('金额不经浮点换算，缺失、方向以及冲销与零值区分', () => {
  expect(formatLedger('baseNet', '-9007199254740993.0100')).toEqual('-9007199254740993.01');
  expect(formatLedger('closing', '0.00000000')).toEqual('0');
  expect(formatLedger('closing', undefined)).toEqual('—');
  expect(formatLedger('payable', false)).toEqual('应收');
  expect(formatLedger('eventType', 'REVERSED')).toEqual('冲销');
  expect(formatLedger('kind', 'prepayment')).toEqual('预付款单');
  expect(formatLedger('number', '000001')).toEqual('000001');
});
it('期间上下限与导出列表路径一致', async () => {
  expect(periodIssue('2026-01-01', '2031-01-01')).toBeUndefined();
  expect(periodIssue('2026-01-01', '2031-01-02')).toBeTruthy();
  expect(periodIssue('2026-01-01')).toBeTruthy();
  expect(periodIssue('2026-12-01', '2026-11-30')).toBeTruthy();
  await ledgerApi.page(input);
  await ledgerApi.exportExcel(input);
  expect(getRequest).toHaveBeenCalledWith('/admin/finance/ledger/page', input);
  expect(getDownload).toHaveBeenCalledWith('/admin/finance/ledger/exports', input);
});
