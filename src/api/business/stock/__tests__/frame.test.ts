import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRequest, putRequest } from '/@/lib/axios';
import { canReadFrame, canView, canWrite, configs, frameApi } from '/@/api/business/stock/stock-api';
import { fromLot, parseRolls } from '/@/components/business/stock/components/detail-lines';

const denied = vi.hoisted(() => new Set<string>());
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has('write:' + resource + '.' + key),
  }),
}));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), putRequest: vi.fn() }));

beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
});

describe('辅料唯一码与装框', () => {
  it('查询、框码、来源及明细权限不可相互替代', () => {
    expect(configs.frame.required).toContain('barcode');
    expect(canReadFrame()).toBe(true);
    for (const key of ['stock:frame:query', 'stockFrame.frameCode', 'stockFrame.lines', 'stockFrame.barcode',
      'supply:inbound:inventory', 'material:accessory:query', 'materialAccessory.name']) {
      denied.add(key);
      expect(canReadFrame(), key).toBe(false);
      denied.clear();
    }
    expect(canView('frame', 'lotId', { materialType: 'fabric' })).toBe(false);
    expect(canView('frame', 'lotId', { styleId: '881' })).toBe(false);
  });
  it('录码和装框操作独立授权，新增列与修改列分别判断', () => {
    expect(canWrite('frame', 'frameCode', true)).toBe(true);
    denied.add('stock:frame:pack');
    expect(canWrite('frame', 'frameCode', true)).toBe(false);
    expect(canWrite('frame', 'barcode', true)).toBe(true);
    denied.add('write:stockFrameCreate.barcode');
    expect(canWrite('frame', 'barcode', true)).toBe(false);
    expect(canWrite('frame', 'barcode', false)).toBe(true);
  });
  it('整框带入只按当前实存，出入码保留前导零与精度', () => {
    const source = { value: '9007199254740993123', label: '00123', lotName: '00123', take: '2.0000000001' };
    expect(fromLot('otherout', source, () => true)).toMatchObject({ lotId: source.value, quantity: source.take });
    expect(parseRolls('00123\t2.0000000001', [], true).entries).toEqual([{ barcode: '00123', quantity: source.take }]);
    expect(parseRolls('00123', [{ barcode: '00123' }], false).issue).toBeTruthy();
  });
  it('装框、清框只提交主键版本和动作允许的字段', () => {
    const row = { id: '9007199254740993123', version: 7, remark: '不回传' };
    frameApi.pack(row, '00007');
    frameApi.unpack(row);
    frameApi.lots(row.id, '00007');
    expect(putRequest).toHaveBeenNthCalledWith(1, '/admin/stock/frame/bindings', { id: row.id, version: 7, frameCode: '00007' });
    expect(putRequest).toHaveBeenNthCalledWith(2, '/admin/stock/frame/releases', { id: row.id, version: 7 });
    expect(getRequest).toHaveBeenCalledWith('/admin/stock/frame/lots', { warehouseId: row.id, frameCode: '00007' });
  });
});
