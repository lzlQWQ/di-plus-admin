import { describe, expect, it, vi } from 'vitest';
import { costApi } from '../cost-api';
import { costAccess, costQuery, costUpdate, sourceModule, type CostRow } from '../cost-model';

const http = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/lib/axios', () => http);
const access = (...denied: string[]) =>
  costAccess({
    permissionsReady: !denied.includes('loading'),
    hasPermission: (p) => !denied.includes(p),
    canViewField: (r, k) => !denied.includes(r + '.' + k),
  });
const base = { id: '9007199254741019', version: 0, revision: 0 };
const row: CostRow = {
  ...base,
  number: 'ZD-01',
  confirmed: false,
  canOperate: true,
  totalAmount: '0.00000011',
  unitCost: '0.00000001',
  issues: [],
  fingerprint: 'trial',
};

describe('制单成本权限与试算', () => {
  it('仅按可查的制单头动态列排序，不能串用其他原单或保留已撤权列', () => {
    const input = { pageNum: 1, pageSize: 20, headerSort: { field: 'ext_7', asc: false } };
    const columns = [{ dataIndex: 'ext_7', headerFilterGroup: 'mpsOrder' }];
    expect(costQuery(input, access(), columns)).toEqual({ pageNum: 1, pageSize: 20, sourceSort: 'ext_7', sourceAsc: false });
    expect(costQuery(input, access('mps:order:query'), columns).sourceSort).toBeUndefined();
    expect(costQuery(input, access(), [{ ...columns[0], headerFilterGroup: 'productionOrder' }]).sourceSort).toBeUndefined();
    expect(costQuery(input, access()).sourceSort).toBeUndefined();
  });
  it.each([
    'loading',
    'mps:cost:query',
    'mps:order:query',
    'mpsOrder.status',
    'order:productionorder:query',
    'productionOrderLine.itemId',
    'productItem.code',
  ])('缺少 %s 时拒绝列表及动作', (denied) => {
    const rights = access(denied);
    expect(rights.allowed()).toBe(false);
    expect(rights.can('export')).toBe(false);
    expect(rights.line('quantity')).toBe(false);
    expect(costUpdate('confirm', row, rights)).toBeUndefined();
  });
  it('明细计价、分类金额和来源数量的授权同时限定派生值', () => {
    const price = access('mpsCostLine.price');
    expect(price.line('amount')).toBe(false);
    expect(price.view('totalAmount')).toBe(false);
    expect(price.view('unitCost')).toBe(false);
    expect(access('mpsCost.accessoryAmount').view('totalAmount')).toBe(false);
    const count = access('mpsOrder.totalQuantity');
    expect(count.view('totalAmount')).toBe(true);
    expect(count.view('unitCost')).toBe(false);
    expect(count.authorized('confirm')).toBe(false);
  });
  it.each(['mps:cost:confirm', 'mpsCost.issues', 'mpsCost.lines', 'mpsCost.laborAmount', 'mpsCostLine.price', 'mpsCostLine.kindCode'])(
    '不能绕过 %s 确认',
    (denied) => {
      expect(costUpdate('confirm', row, access(denied))).toBeUndefined();
    }
  );
  it('提交精确字符串主键及零版本，不回传金额，拒绝缺价或缺少试算指纹', () => {
    expect(costUpdate('confirm', row, access())).toEqual({ ...base, fingerprint: 'trial' });
    expect(costUpdate('confirm', { ...row, totalAmount: '0', unitCost: '0' }, access())).toBeDefined();
    for (const patch of [
      { confirmed: true },
      { confirmed: undefined },
      { fingerprint: '' },
      { issues: ['缺价'] },
      { issues: undefined },
      { canOperate: false },
      { totalAmount: undefined },
      { revision: undefined },
    ]) {
      expect(costUpdate('confirm', { ...row, ...patch }, access())).toBeUndefined();
    }
  });
  it('撤销只能作用于已确认记录，不受重新试算出现缺项影响', () => {
    const approved = { ...row, confirmed: true, issues: ['单价缺失'] };
    expect(costUpdate('revoke', approved, access('mps:cost:confirm'))).toEqual(base);
    expect(costUpdate('revoke', approved, access('mps:cost:revoke'))).toBeUndefined();
    expect(costUpdate('revoke', row, access())).toBeUndefined();
  });
  it('查询保留未确认、制单限定和来源动态值，撤权后不提交隐列排序和标题条件', () => {
    const input = {
      pageNum: 1,
      pageSize: 20,
      mpsId: row.id,
      confirmed: false,
      keyword: ' ZD ',
      extensionFilter: '{"n":["0"]}',
      startDate: '2026-02-01',
      endDate: '2026-02-28',
    };
    expect(
      costQuery(
        {
          ...input,
          headerFilters: [
            { field: 'number', value: 'A' },
            { field: 'price', value: 'x' },
            { field: 'totalAmount', value: '5' },
          ],
          headerSort: { field: 'totalAmount', asc: true },
        },
        access('mpsCost.totalAmount', 'mpsOrder.date')
      )
    ).toEqual({
      pageNum: 1,
      pageSize: 20,
      mpsId: row.id,
      confirmed: false,
      keyword: 'ZD',
      extensionFilter: input.extensionFilter,
      headerFilters: [{ field: 'number', value: 'A' }],
    });
    expect(costQuery({ ...input, endDate: undefined }, access()).startDate).toBeUndefined();
  });
  it('来源类型区分生产退料、外协退料并拒绝未知来源及越权链接', () => {
    const line = { sourceId: '98989898989898989', sourceNo: 'P1', kindCode: 'Refund' };
    expect(sourceModule(line, access())).toBe('supplyRefund');
    expect(sourceModule({ ...line, kindCode: 'refund' }, access())).toBe('cooperationRefund');
    expect(sourceModule({ ...line, kindCode: 'constructor' }, access())).toBeUndefined();
    expect(sourceModule(line, access('mpsCostLine.sourceNo'))).toBeUndefined();
  });
  it('核对六个接口，导出携带完整查询', () => {
    const url = '/admin/mps/cost';
    const query = { pageNum: 1, pageSize: 20, confirmed: false };
    costApi.page(query);
    costApi.detail(row.id);
    costApi.history(row.id);
    costApi.exportExcel(query);
    costApi.confirm({ ...base, fingerprint: 'trial' });
    costApi.revoke(base);
    expect(http.getRequest.mock.calls).toEqual([[url + '/page', query], [url + '/' + row.id], [url + '/' + row.id + '/history']]);
    expect(http.postRequest.mock.calls).toEqual([
      [url + '/confirm', { ...base, fingerprint: 'trial' }],
      [url + '/revoke', base],
    ]);
    expect(http.getDownload).toHaveBeenCalledWith(url + '/exports', query);
  });
});
