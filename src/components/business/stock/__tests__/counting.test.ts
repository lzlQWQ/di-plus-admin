import { beforeEach, describe, expect, it, vi } from 'vitest';
import { allowed, canView, canWrite, previewStockScans } from '/@/api/business/stock/stock-api';
import { countApi } from '/@/api/business/stock/count-api';
import { choices, difference, fromLot, numberIssue, parseCountCodes } from '/@/components/business/stock/components/detail-lines';

const state = vi.hoisted(() => ({ denied: new Set<string>(), get: vi.fn(), post: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: state.get, postRequest: state.post, putRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !state.denied.has(key),
    canViewField: (resource: string, key: string) => !state.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !state.denied.has(resource + '.' + key),
  }),
}));

describe('库存盘点', () => {
  beforeEach(() => state.denied.clear());
  it('清单按原码及原行核对，保留实盘零和空白，任一行不合规均不带入', () => {
    const parsed = parseCountCodes('00001\t0\r\naB\t0.0000000001\nAb\n', false, 3);
    expect(parsed.entries).toEqual([
      { barcode: '00001', quantity: '0' },
      { barcode: 'aB', quantity: '0.0000000001' },
      { barcode: 'Ab', quantity: undefined },
    ]);
    expect(parseCountCodes('a\n\na ', false, 3).issue).toContain('第 3 行');
    expect(parseCountCodes('a\nb\t-1', false, 2).entries).toEqual([]);
    expect(parseCountCodes('a\nb', false, 1).issue).toContain('分单');
    expect(parseCountCodes('a\t0', true, 1).issue).toContain('框码');
    expect(parseCountCodes('a'.repeat(101), true, 1).issue).toContain('100');
    expect(parseCountCodes('a'.repeat(161), false, 1).issue).toContain('160');
    expect(parseCountCodes(Array.from({ length: 51 }, (_, i) => 'F' + i).join('\n'), true, 500).issue).toContain('50');
  });
  it('预览按目标单据、原码和框码分别授权，不提交实盘量', async () => {
    const groups = [[{ value: '90', label: '01' }], [{ value: '31', label: '02' }]];
    const body = { warehouseId: '11', codes: ['01', '02'] };
    state.post.mockResolvedValue({ data: groups });
    for (const kind of ['count', 'transfer', 'otherout'] as const) {
      expect(await previewStockScans(kind, '11', body.codes, true)).toEqual(groups);
      expect(state.post).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/frame-previews', body);
      if (kind === 'otherout') {
        await expect(previewStockScans(kind, '11', body.codes, false)).rejects.toThrow('整框');
      } else {
        expect(await previewStockScans(kind, '11', body.codes, false)).toEqual(groups);
        expect(state.post).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/scan-previews', body);
      }
    }
  });
  it('面料、辅料与成品逐类核对权限，不能以另外一类代替', () => {
    const row = { materialType: 'fabric', materialId: '10' };
    expect(canView('count', 'materialId', row)).toBe(true);
    state.denied.add('stock:count:fabric');
    expect(canView('count', 'materialId', row)).toBe(false);
    expect(canView('count', 'materialId', { ...row, materialType: 'accessory' })).toBe(true);
    state.denied.add('stock:count:finished');
    expect(canView('count', 'styleId')).toBe(false);
    state.denied.add('stockCountCreate.quantity');
    expect(canWrite('count', 'quantity', true)).toBe(false);
    expect(canWrite('count', 'quantity', false)).toBe(true);
  });
  it('先提交再审核且两者独立，撤回不替代反审核', () => {
    const draft = { id: '21', version: 0, status: 'DRAFT', submitRequired: true };
    expect(allowed('count', draft, 'submit')).toBe(true);
    expect(allowed('count', draft, 'approve')).toBe(false);
    expect(allowed('transfer', draft, 'submit')).toBe(false);
    const sent = { ...draft, status: 'SUBMITTED' };
    expect(allowed('count', sent, 'withdraw')).toBe(true);
    expect(allowed('count', sent, 'approve')).toBe(true);
    expect(allowed('count', sent, 'post')).toBe(false);
    state.denied.add('stock:count:withdraw');
    expect(allowed('count', sent, 'withdraw')).toBe(false);
    expect(allowed('count', sent, 'approve')).toBe(true);
  });
  it('扫码保留前导零和账面界标，实盘零和空值不同', async () => {
    const item = { value: '7', label: '卷一', eventMark: '9', balance: '0.0000000001' };
    state.get.mockResolvedValue({ data: [item] });
    await countApi.scan('3', '0009', false);
    expect(state.get).toHaveBeenCalledWith('/admin/stock/count/scan', { warehouseId: '3', code: '0009' });
    await countApi.scan('3', '0009', true);
    expect(state.get).toHaveBeenCalledWith('/admin/stock/count/frame-scan', { warehouseId: '3', code: '0009' });
    const line = fromLot('count', { ...item, take: '0' }, () => true);
    expect(line.eventMark).toBe('9');
    expect(numberIssue('count', 'quantity', '0')).toBeUndefined();
    expect(difference(line)).toBe('-0.0000000001');
    expect(choices('count', [item], [line], [], () => true)).toEqual([]);
  });
  it('条件建盘不截断为选项页，纠错回写只针对目标单据', async () => {
    const items = Array.from({ length: 511 }, (_, index) => ({ value: String(index + 1), label: '标签' }));
    state.get.mockResolvedValue({ data: items });
    expect(await countApi.collect({ warehouseId: '5', goods: 'fabric' })).toHaveLength(511);
    const rows = [{ rowNumber: 2, data: { number: 'PD01', version: '1', rowKey: 'R12', lot: '0008', quantity: '0' } }];
    state.post.mockResolvedValue({ data: { status: 'SUCCESS' } });
    await countApi.workbook('115').importRows(rows);
    expect(state.post).toHaveBeenCalledWith('/admin/stock/count/115/workbook/imports', { rows });
  });
});
