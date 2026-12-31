import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, reactive, ref } from 'vue';
import { settle } from '/@/test-utils/renderer';
import type { Candidate, DocumentRow, Line } from '/@/api/business/stock/transport/transport-model';
import { linkedKeys, useTransportSources, warehouseVisible } from './transport-references';

const get = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: get }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({ generation: 1 }), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));

const denied = reactive(new Set<string>());
const user = {
  dynamicResources: new Set(['stockSale', 'stockPacking', 'supplyProgress', 'stockAllocate', 'supplyFabricDelivery', 'supplyAccessoryDelivery',
    'fabricPurchase', 'accessoryPurchase', 'productItem']),
  permissionsReady: true,
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (source: string, key: string) => !denied.has(source + '.' + key),
};
let scope = effectScope();
function detail(kind: DocumentRow['kind'], rows: Line[]) {
  return scope.run(() => useTransportSources<Line>({
    kind: () => kind, rows: () => rows, view: 'detail', enabled: () => true,
  }))!;
}
beforeEach(() => {
  scope = effectScope();
  denied.clear();
  get.mockReset().mockImplementation(async (url: string, { ids = '' }: { ids?: string }) => ({
    data: {
      columns: [{ code: 'ext_1', label: '附注' }],
      rows: ids.split(',').filter(Boolean).map(id => ({ id, values: { ext_1: url.split('/')[3] + '/' + id } })),
    },
  }));
});
afterEach(() => scope.stop());

describe('装运实际来源', () => {
  it.each([
    ['INBOUND', 'PROGRESS', 'supplyProgress'],
    ['CABINET', 'ACCESSORY', 'supplyAccessoryDelivery'],
    ['PLAN', 'ALLOCATE', 'stockAllocate'],
  ] as const)('%s 引用 %s 只提交对应原单键', async (kind, sourceType, source) => {
    const lines: Line[] = [{ id: '32', sourceType, sourceId: '873', sourceLabel: '单据' }];
    const fields = detail(kind, lines);
    await settle();
    expect(get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/' + source + '/references', { ids: '873', view: 'detail' });
    expect(fields.columns.value[0].companyDisplay(lines[0])).toBe(source + '/873');
  });

  it('预装柜同号来源按类型独立投影，手写标签和错类型不能产生引用，撤权后旧回调立刻失效', async () => {
    const rows: Line[] = [
      { sourceType: 'SALE', sourceId: '8', sourceLabel: '销售' },
      { sourceType: 'PACKING', sourceId: '8', sourceLabel: '装箱' },
      { sourceType: 'SALE', sourceLabel: '8' },
      { sourceType: 'PROGRESS', sourceId: '8', sourceLabel: '不属于预装柜' },
    ];
    const original = JSON.stringify(rows);
    const fields = detail('CABINET', rows);
    await settle();
    expect(get).toHaveBeenCalledTimes(2);
    const [sale, packing] = fields.columns.value;
    expect(rows.map(sale.companyDisplay)).toEqual(['stockSale/8', '—', '—', '—']);
    expect(rows.map(packing.companyDisplay)).toEqual(['—', 'stockPacking/8', '—', '—']);
    expect(JSON.stringify(rows)).toBe(original);
    denied.add('stockTransport.sourceId');
    expect(fields.columns.value).toEqual([]);
    expect(sale.headerValue(rows[0])).toBe('');
  });

  it('候选和已选核对只读取当前集合，目标权限与来源权限均不可缺', async () => {
    const rows = ref<Candidate[]>([{ label: '面料送货', value: '90071992547409921' }, { label: '送货', value: '2' }]);
    const fields = scope.run(() => useTransportSources<Candidate>({
      kind: () => 'CABINET', selectedType: () => 'FABRIC', rows: () => rows.value, enabled: () => true, view: 'list',
    }))!;
    await settle();
    expect(get).toHaveBeenLastCalledWith('/admin/pageFields/supplyFabricDelivery/references', { ids: '2,90071992547409921', view: 'list' });
    rows.value = rows.value.slice(0, 1);
    await settle();
    expect(get).toHaveBeenLastCalledWith('/admin/pageFields/supplyFabricDelivery/references', { ids: '90071992547409921', view: 'list' });
    expect(fields.columns.value[0].companyDisplay({ value: '2', label: '送货' })).toBe('—');
    denied.add('supplyFabricDelivery.ext_1');
    expect(fields.columns.value).toEqual([]);
    denied.add('basicWarehouse.name');
    expect(warehouseVisible(user)).toBe(false);
  });

  it('销售装箱按实际出库单键反查，入库和同号计划无此引用，撤权同步清空表头和旧列', async () => {
    const chosen = { value: '42', label: '装箱', saleId: '90071992547409923', saleNumber: 'XS-22' };
    const keys = linkedKeys(chosen, 'PACKING');
    expect(keys).toEqual({ saleId: chosen.saleId, saleNumber: chosen.saleNumber });
    expect(linkedKeys(chosen, 'SALE')).toEqual({});
    expect(linkedKeys({ ...chosen, saleNumber: ' ' }, 'PACKING')).toEqual({});
    const rows: Line[] = [
      { sourceType: 'PACKING', sourceId: '42', sourceLabel: '装箱', ...keys },
      { sourceType: 'PACKING', sourceId: '22', sourceLabel: '装箱' },
      { sourceType: 'PACKING', sourceId: '22', sourceLabel: '', ...keys },
      { sourceType: 'SALE', sourceId: '42', sourceLabel: '直接出库', ...keys },
    ];
    const fields = detail('CABINET', rows);
    await settle();
    expect(get).toHaveBeenCalledWith('/admin/pageFields/stockSale/references', { ids: '42,' + chosen.saleId, view: 'detail' });
    const original = fields.saleColumns.value[0];
    expect(rows.map(original.headerValue)).toEqual(['XS-22', '', '', '']);
    const column = fields.columns.value.find(field => field.companyDisplay(rows[0]) === 'stockSale/' + chosen.saleId)!;
    expect(rows.map(column.companyDisplay)).toEqual(['stockSale/' + chosen.saleId, '—', '—', '—']);
    for (const perm of [
      'stockPacking.documentNumber', 'stockPacking.kind', 'stockPacking.quantity', 'stockPacking.status',
      'stockSale.number', 'stock:sale:query', 'stock:packing:query',
    ]) {
      denied.add(perm);
      expect(fields.saleColumns.value).toEqual([]);
      expect(original.headerValue(rows[0])).toBe('');
      expect(column.headerValue(rows[0])).toBe('');
      denied.delete(perm);
    }
  });

  it('空运按所属采购单原键及类别批查，不借用行号或同号另一类采购记录', async () => {
    const rows: Line[] = [
      { sourceType: 'PURCHASE', sourceId: '1', sourceLabel: '标签', sourceParentKind: 'fabricPurchase', sourceParentId: '9' },
      { sourceType: 'PURCHASE', sourceId: '2', sourceLabel: '标签', sourceParentKind: 'accessoryPurchase', sourceParentId: '9' },
      { sourceType: 'PURCHASE', sourceId: '9', sourceLabel: '旧行' },
      { sourceType: 'PURCHASE', sourceId: '3', sourceParentKind: 'fabricPurchase', sourceParentId: '10' },
    ];
    const fields = detail('AIR', rows);
    await settle();
    expect(get).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledWith('/admin/pageFields/fabricPurchase/references', { ids: '9', view: 'detail' });
    expect(get).toHaveBeenCalledWith('/admin/pageFields/accessoryPurchase/references', { ids: '9', view: 'detail' });
    expect(rows.map(fields.columns.value[0].companyDisplay)).toEqual(['fabricPurchase/9', '—', '—', '—']);
    denied.add('stockTransport.quantity');
    expect(fields.columns.value).toEqual([]);
  });

  it('预约票只使用确切的款号或条码键，库存批次不能替代，候选的无关字段不带入', async () => {
    const rows: Line[] = [
      { sourceType: 'LOT', sourceId: '1', sourceLabel: '批次甲', itemId: '31', skuId: '41' },
      { sourceType: 'LOT', sourceId: '2', sourceLabel: '批次乙', skuId: '42' },
      { sourceType: 'LOT', sourceId: '31', sourceLabel: '旧批次' },
    ];
    const fields = detail('BOOKING', rows);
    await settle();
    expect(get).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledWith('/admin/pageFields/productItem/references', { ids: '31', view: 'detail' });
    expect(get).toHaveBeenCalledWith('/admin/pageFields/productBarcode/references', { ids: '42', view: 'detail' });
    expect(rows.map(fields.columns.value[0].companyDisplay)).toEqual(['productItem/31', '—', '—']);
    expect(rows.map(fields.columns.value[1].companyDisplay)).toEqual(['—', 'productBarcode/42', '—']);
    const candidate = { value: '1', label: '批次甲', skuId: '42', sourceParentId: '11', ext_1: '不可带入' };
    expect(linkedKeys(candidate, 'LOT')).toEqual({ skuId: '42' });
    expect(linkedKeys(candidate, 'PURCHASE')).toEqual({});
  });
});
