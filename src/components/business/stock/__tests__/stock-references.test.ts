import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, reactive } from 'vue';
import type { Line } from '/@/api/business/stock/stock-api';
import { copyStockParents, fromLot, rememberStockParent, stockParentId } from '../components/detail-lines';
import { stockChoice, useStockReferences } from '../stock-references';

const api = vi.hoisted(() => ({ read: vi.fn() }));
const denied = reactive(new Set<string>());
const user = {
  permissionsReady: true,
  permissionVersion: 'A',
  dynamicResources: new Set(['basicWarehouse', 'basicLocation', 'productItem', 'materialItem', 'materialAccessory', 'stockAllocate', 'salesOrder', 'mpsOrder']),
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  canEditField: () => false,
};
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.read, putRequest: vi.fn(), postRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({ token: 'A', generation: 1, loginStamp: 1 }), isCurrentSession: () => true }));

let scope = effectScope();
const source = '/admin/pageFields/';
beforeEach(() => {
  scope = effectScope();
  denied.clear();
  api.read.mockReset().mockImplementation(async (url: string, { ids }: { ids?: string }) => ({
    data: {
      columns: [{ code: 'ext_1', label: '附注' }],
      rows: (ids ? ids.split(',') : []).map(id => ({ id, values: { ext_1: url.split('/')[3] + ':' + id } })),
    },
  }));
});
afterEach(() => scope.stop());
const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe('库存单据只读来源字段', () => {
  it('调出与调入分别定位，合并同源查询，收回列权限后旧回调也不返回内容', async () => {
    const row = { warehouseId: '9223372036854775101', targetWarehouseId: '22' };
    const fields = reactive(new Set(['warehouseName', 'targetWarehouseName']));
    const columns = scope.run(() => useStockReferences('transfer', 'list', () => [row, row], key => fields.has(key)))!;
    await flush();
    expect(api.read).toHaveBeenCalledTimes(1);
    expect(api.read.mock.calls[0][0]).toBe(source + 'basicWarehouse/references');
    expect(new Set(api.read.mock.calls[0][1].ids.split(','))).toEqual(new Set([row.warehouseId, row.targetWarehouseId]));
    const [out, incoming] = columns.value;
    expect(out.companyDisplay(row)).toBe('basicWarehouse:' + row.warehouseId);
    expect(incoming.companyDisplay(row)).toBe('basicWarehouse:22');
    expect(out.key).not.toBe(incoming.key);
    fields.delete('targetWarehouseName');
    expect(incoming.headerValue(row)).toBe('');
    expect(columns.value).toHaveLength(1);
    denied.add('stockTransfer.warehouseId');
    expect(columns.value).toHaveLength(0);
    expect(out.headerValue(row)).toBe('');
  });

  it('同号面料和辅料分开取值，缺类别或缺主键的历史行不推断，不污染草稿', async () => {
    const rows: Line[] = [
      { materialId: '11', materialType: 'fabric' }, { materialId: '11', materialType: 'accessory' },
      { materialId: '11', materialName: '面料' }, { materialType: 'fabric', materialName: '11' },
    ];
    const snapshot = JSON.stringify(rows);
    const columns = scope.run(() => useStockReferences('otherin', 'detail', () => rows, field => field === 'materialId'))!;
    await flush();
    expect(api.read).toHaveBeenCalledTimes(2);
    expect(columns.value.map(column => rows.map(row => column.companyDisplay(row)))).toEqual([
      ['materialItem:11', '—', '—', '—'], ['—', 'materialAccessory:11', '—', '—'],
    ]);
    expect(JSON.stringify(rows)).toBe(snapshot);
    denied.add('material:item:query');
    expect(columns.value.map(item => item.title)).toEqual(['辅料·附注']);
  });

  it('批次、制单行和来源单行不能当作单头，复制保留真实关联，转单不带展示元数据', async () => {
    const row = fromLot('sale', {
      value: '441', label: '配货单第 1 行', sourceDocumentId: '41', mpsLineId: '882', mpsId: '82',
      lotId: '123', styleId: '19', take: '1',
    }, () => true, true);
    const copy: Line = { ...row };
    copyStockParents(row, copy);
    expect(stockParentId(copy, 'sourceLineId')).toBe('41');
    expect(stockParentId(copy, 'mpsLineId')).toBe('82');
    expect(row).not.toHaveProperty('sourceDocumentId');
    expect(row).not.toHaveProperty('mpsId');
    const history: Line = { sourceLineId: '441', mpsLineId: '882', lotId: '123', styleId: '19' };
    const columns = scope.run(() => useStockReferences('sale', 'detail', () => [copy, history],
      field => ['sourceLineId', 'mpsLineId'].includes(field)))!;
    await flush();
    expect(columns.value.map(c => c.companyDisplay(copy))).toEqual(['mpsOrder:82', 'stockAllocate:41']);
    expect(columns.value.map(c => c.companyDisplay(history))).toEqual(['—', '—']);
    copy.sourceLineId = '442';
    expect(stockParentId(copy, 'sourceLineId')).toBeUndefined();
  });

  it('重新选择订单时只使用本次候选主键，清空和撤权后禁止沿用旧单', () => {
    const row = reactive<Line>({ salesLineId: '3', salesOrderId: '31', skuId: '7', styleId: '6' });
    const option = { value: '4', label: '同名订单', salesOrderId: '92' };
    expect(stockChoice('allocate', 'salesLineId', row, option)?.id).toBe('92');
    expect(stockChoice('allocate', 'salesLineId', row, { value: '4', label: '历史订单' })?.id).toBeUndefined();
    row.salesLineId = option.value;
    rememberStockParent(row, 'salesLineId', option);
    expect(stockParentId(row, 'salesLineId')).toBe('92');
    denied.add('stockAllocate.salesLineId');
    expect(stockChoice('allocate', 'salesLineId', row)).toBeUndefined();
    row.salesLineId = undefined;
    rememberStockParent(row, 'salesLineId');
    expect(stockParentId(row, 'salesLineId')).toBeUndefined();
  });
});
