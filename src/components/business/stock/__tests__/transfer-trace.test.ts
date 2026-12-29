import { beforeEach, describe, expect, it, vi } from 'vitest';
import { allowed, canView, canWrite, changes, stockApi } from '/@/api/business/stock/stock-api';
import { choices, fromLot } from '/@/components/business/stock/components/detail-lines';

const access = vi.hoisted(() => ({ denied: new Set<string>(), getRequest: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: access.getRequest, postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !access.denied.has(key),
    canViewField: (resource: string, key: string) => !access.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !access.denied.has(resource + '.' + key),
  }),
}));

describe('调拨批次和条码', () => {
  beforeEach(() => access.denied.clear());
  it('按来源分面辅料并区分新建和修改', () => {
    const row = { materialType: 'fabric', materialId: '10' };
    expect(canWrite('transfer', 'targetSpec', true, row)).toBe(true);
    access.denied.add('stockTransferCreate.targetSpec');
    expect(canWrite('transfer', 'targetSpec', true, row)).toBe(false);
    expect(canWrite('transfer', 'targetSpec', false, row)).toBe(true);
    access.denied.add('stock:transfer:fabric');
    expect(canView('transfer', 'materialId', row)).toBe(false);
    expect(canView('transfer', 'materialId', { ...row, materialType: 'accessory' })).toBe(true);
    access.denied.add('stock:transfer:reclassify');
    expect(canWrite('transfer', 'targetColor', false, { ...row, materialType: 'accessory' })).toBe(false);
  });
  it('按非数值条码查批，原稿占用与新增行占用相抵', () => {
    stockApi('transfer').options('lotId', undefined, undefined, '20', undefined, { materialCode: '00089' });
    expect(access.getRequest).toHaveBeenCalledWith('/admin/stock/transfer/options/lotId', expect.objectContaining({ materialCode: '00089' }));
    stockApi('transfer').options('lotId', undefined, undefined, '20', undefined, { barcode: 'SKU01' });
    expect(access.getRequest).toHaveBeenLastCalledWith('/admin/stock/transfer/options/lotId', expect.objectContaining({ barcode: 'SKU01' }));
    const lot = { value: '9', label: '原批', available: '1.05', materialId: '10' };
    const rows = choices('transfer', [lot], [{ lotId: '9', quantity: '1.01' }], [], () => true);
    const row = fromLot('transfer', { ...rows[0], take: rows[0].available as string }, () => true);
    expect(row.quantity).toBe('0.04');
    expect(changes({ ...row, scanCode: '00089' }, row, ['scanCode', 'quantity'])).toEqual({ scanCode: '00089' });
    expect(choices('transfer', [lot], [{ lotId: '9', quantity: '1.05' }], [], () => true)).toHaveLength(0);
  });
  it('强审要求手工草稿及原因，条码启停额外检查状态修改权', () => {
    const draft = { id: '1', version: 1, status: 'DRAFT', reason: '核对后紧急调拨' };
    expect(allowed('transfer', draft, 'forceapprove')).toBe(true);
    expect(allowed('transfer', { ...draft, manualEditLocked: true }, 'forceapprove')).toBe(false);
    expect(allowed('transfer', { ...draft, reason: '   ' }, 'forceapprove')).toBe(false);
    expect(allowed('transfer', { ...draft, lines: [{ materialId: '6' }, { styleId: '12' }] }, 'forceapprove')).toBe(false);
    access.denied.add('stock:transfer:forceapprove');
    expect(allowed('transfer', draft, 'forceapprove')).toBe(false);
    expect(allowed('transfer', draft, 'approve')).toBe(true);
    const posted = { ...draft, status: 'POSTED', barcodeState: 'true' };
    expect(allowed('roll', posted, 'stopcode')).toBe(true);
    expect(allowed('roll', posted, 'startcode')).toBe(false);
    access.denied.add('stockRoll.barcodeState');
    expect(allowed('roll', posted, 'stopcode')).toBe(false);
  });
});
