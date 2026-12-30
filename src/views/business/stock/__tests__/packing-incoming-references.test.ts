import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, reactive } from 'vue';
import { settle } from '/@/test-utils/renderer';
import { packingApi } from '/@/api/business/stock/packing/packing-api';
import { packingLabels, type Plan } from '/@/api/business/stock/packing/packing-model';
import { draftPatch, type IncomingRow } from '/@/api/business/stock/incoming/incoming-model';
import { useIncomingReferences } from '../incoming/references';
import { usePackingDocuments } from '../packing/references';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, putRequest: api.put, postRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({ generation: 1 }), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
const user = reactive({
  dynamicResources: new Set(['stockSale', 'stockSelfin', 'stockOtherin', 'stockIncoming', 'customer', 'basicWarehouse', 'processOutsource']),
  permissionsReady: true,
  permissionVersion: '1',
  fieldPermissionMap: new Map<string, boolean>(),
  denied: new Set<string>(),
  hasPermission(op: string): boolean { return !this.denied.has(op); },
  canViewField(resource: string, code: string): boolean { return !this.denied.has(resource + ':' + code); },
});

let scope: ReturnType<typeof effectScope>;
beforeEach(() => {
  scope = effectScope();
  user.denied.clear();
  api.get.mockReset().mockImplementation(async (url: string, { ids = '' }: { ids?: string }) => ({
    data: {
      columns: [{ code: 'ext_2', label: '编号' }],
      rows: ids.split(',').filter(Boolean).map(id => ({ id, values: { ext_2: url.split('/')[3] + '-' + id } })),
    },
  }));
  api.put.mockReset().mockResolvedValue({ data: 'BOX' });
});
afterEach(() => scope.stop());

describe('来料加工及装箱只读引用', () => {
  it('做板与上游单按各自主键读取，名称、客户款号和手填尺码都不能生成来源键', async () => {
    const rows: IncomingRow[] = [{
      id: '7', version: 4, boardId: '81', boardNumber: '0001', sourceId: '82', sourceNumber: '0001',
      customerId: '41', customerName: '客户', warehouseId: '42', processId: '43',
    }, {
      id: '8', version: 1, customerItem: '41', customerName: '客户', sizeCode: '43', boardNumber: '81', sourceNumber: '82',
    }];
    const snapshot = JSON.stringify(rows);
    const cols = scope.run(() => useIncomingReferences(() => rows, () => true, () => true))!;
    await settle();
    expect(api.get).toHaveBeenCalledTimes(4);
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/stockIncoming/references', { ids: '81,82', view: 'list' });
    expect(cols.value.map(c => c.companyDisplay(rows[0]))).toEqual([
      'stockIncoming-81', 'stockIncoming-82', 'customer-41', 'basicWarehouse-42', 'processOutsource-43',
    ]);
    expect(cols.value.every(c => c.companyDisplay(rows[1]) === '—')).toBe(true);
    expect(JSON.stringify(rows)).toBe(snapshot);
    expect(draftPatch({ ...rows[0], kind: 'BOARD', remark: '仅改备注' }, rows[0], () => true)).toEqual({ remark: '仅改备注' });
  });

  it('隐藏名称、关联键缺权及来源无查询权都不发请求，空关联保留可见列头', async () => {
    user.denied.add('basic:warehouse:query');
    const cols = scope.run(() => useIncomingReferences(
      () => [{ id: '9', version: 2, customerId: '1', sourceId: '2', boardId: '3', warehouseId: '4' }],
      field => !['customerName', 'sourceNumber'].includes(field),
      key => key !== 'boardId'
    ))!;
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/processOutsource/references', { view: 'list' });
    expect(cols.value.map(c => c.title)).toEqual(['本厂工序·编号']);
  });

  it('单件预览使用真实款号键，不能把单件主键、SKU 键或规格文本当成款号', () => {
    const plan: Plan = {
      id: '22', version: 2, boxes: [{
        id: '23', boxCode: 'BOX', pieces: [
          { id: '27', pieceCode: '001', sku: '历史规格', stopped: false, itemId: '88', skuId: '66' },
          { id: '28', pieceCode: '002', sku: '88', stopped: false, skuId: '88' },
          { id: '29', pieceCode: '003', sku: '停用', stopped: true, itemId: '77' },
        ],
      }],
    };
    expect(packingLabels(plan, true)).toEqual([
      { code: '001', text: 'BOX', detail: '历史规格', itemId: '88' },
      { code: '002', text: 'BOX', detail: '88' },
    ]);
    expect(packingLabels(plan, false)[0]).not.toHaveProperty('itemId');
  });

  it('同号跨类别的装箱来源不串值，合箱只带计划键、版本及扫描码', async () => {
    const plans: Plan[] = [
      { id: '1', version: 2, kind: 'sale', documentId: '9007199254740999', documentNumber: '88' },
      { id: '2', version: 3, kind: 'selfin', documentId: '9007199254740999', documentNumber: '88' },
      { id: '3', version: 4, kind: 'sale', documentNumber: '9007199254740999' },
      { id: '4', version: 5, kind: 'otherin', documentId: '55' },
    ];
    user.denied.add('stockOtherin:number');
    const cols = scope.run(() => usePackingDocuments(() => plans, () => true, 'detail'))!;
    await settle();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/stockSelfin/references', { ids: '9007199254740999', view: 'detail' });
    const [sale, selfin] = cols.value;
    expect(plans.map(sale.companyDisplay)).toEqual(['stockSale-9007199254740999', '—', '—', '—']);
    expect(plans.map(selfin.companyDisplay)).toEqual(['—', 'stockSelfin-9007199254740999', '—', '—']);
    user.denied.add('stock:sale:query');
    await settle();
    expect(sale.companyDisplay(plans[0])).toBe('—');
    expect(cols.value).toHaveLength(1);
    await packingApi.bundle('combine', [plans[0], plans[2]], ['00098']);
    expect(api.put).toHaveBeenCalledExactlyOnceWith('/admin/stock/packing/actions/combine', {
      plans: [{ id: '1', version: 2 }, { id: '3', version: 4 }], codes: ['00098'],
    });
  });
});
