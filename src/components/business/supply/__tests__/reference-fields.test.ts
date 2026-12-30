import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, h, reactive, ref } from 'vue';
import { all, content, node, renderer, settle } from '/@/test-utils/renderer';
import ReferenceOption from '../reference-option.vue';
import type { SupplyOption, SupplyRow } from '/@/api/business/supply/supply-api';
import { productionOrderId, referenceId, referenceText, selectOptions, supplyBindings, supplyReference,
  useSupplyColumns, useSupplyListReferences } from '../references';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({ generation: 1 }), isCurrentSession: () => true,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
const user = reactive({
  dynamicResources: new Set(['fabricPurchase', 'accessoryPurchase', 'supplyReceipt', 'supplyInbound', 'materialItem']),
  permissionsReady: true,
  permissionVersion: '1',
  fieldPermissionMap: new Map<string, boolean>(),
  denied: new Set<string>(),
  hasPermission(op: string): boolean { return !this.denied.has(op); },
  canViewField(resource: string, field: string): boolean { return !this.denied.has(resource + '.' + field); },
});
const lineId = '90071992547409921';
const headId = '90071992547409922';
function reference(key: string, source: string, id = headId) {
  return { referenceKeys: { [key]: { source, id } } };
}
const row = { id: '10', version: 3, status: 'DRAFT', number: 'SH01' };
let scope = effectScope();
beforeEach(() => {
  scope = effectScope();
  user.denied.clear();
  api.get.mockReset().mockImplementation((url: string, { ids = '' }: { ids?: string }) => ({
    data: {
      columns: [{ code: 'ext_1', label: '色组' }],
      rows: ids.split(',').filter(Boolean).map(id => ({ id, values: { ext_1: url.split('/')[3] + '-' + id } })),
    },
  }));
});
afterEach(() => scope.stop());

describe('供货引用保持真实来源、字段权限和单据历史值', () => {
  it('长候选保留原始标签和完整读屏、悬停文本，撤权后不残留标题', async () => {
    const label = '原采购单 · 色号与历史规格'.repeat(5);
    const detail = ref('面料·色组：深蓝');
    const root = node('root');
    const app = renderer.createApp({ render: () => h(ReferenceOption, { label, detail: detail.value }) });
    app.mount(root);
    try {
      const option = () => all(root).find(item => item.props.class === 'supply-option')!;
      expect(option().props.title).toBe(label + ' · ' + detail.value);
      expect(option().props['aria-label']).toBe(option().props.title);
      detail.value = '';
      await settle();
      expect(content(root)).toBe(label);
      expect(option().props.title).toBe(label);
      expect(option().props['aria-label']).toBe(label);
    } finally {
      app.unmount();
    }
  });

  it('采购与生产明细、制单配码均不能拿行号代替单头', () => {
    for (const [key, source] of [['purchaseId', 'fabricPurchase'], ['productionId', 'productionOrder'], ['mpsLineId', 'mpsOrder']]) {
      expect(supplyReference('Receipt', key, lineId, { label: headId })).toBeUndefined();
      expect(supplyReference('Receipt', key, lineId, reference(key, source))).toEqual({ source, id: headId });
      expect(supplyReference('Receipt', key, lineId, reference(key, 'supplyReceipt'))).toBeUndefined();
    }
    expect(productionOrderId({ productionIdLabel: headId })).toBeUndefined();
    expect(productionOrderId(reference('productionId', 'productionOrder'))).toBe(headId);
    expect(supplyReference('Issue', 'demand', headId + '/20/3')).toEqual({ source: 'materialPlan', id: headId });
    expect(supplyReference('Issue', 'demand', '订单 ' + headId + '/20/3')).toBeUndefined();
    for (const value of [0, 201, '0', ' 01', 'A01', '-1', '1.00', '9223372036854775808']) expect(referenceId(value)).toBeUndefined();
  });

  it('未返回映射的库存批次、检验来源、工厂产线、检验登录账号和手填值不参与引用', () => {
    for (const key of ['sourceId', 'reservationId', 'originalId', 'materialId', 'party', 'lineId', 'inspectorId'])
      expect(supplyReference('Issue', key, lineId, { label: '面料 ' + lineId })).toBeUndefined();
    expect(supplyReference('FabricQuality', 'sourceId', lineId, reference('sourceId', 'fabricPurchase'))).toEqual({ source: 'fabricPurchase', id: headId });
    expect(supplyReference('AccessoryQuality', 'sourceId', lineId, reference('sourceId', 'fabricPurchase'))).toBeUndefined();
    expect(supplyReference('Inbound', 'sourceId', lineId, reference('sourceId', 'supplyAccessoryQuality'))).toBeUndefined();
    expect(supplyReference('Inbound', 'sourceId', headId, reference('sourceId', 'supplyAccessoryQuality'))?.id).toBe(headId);
    expect(supplyReference('Inbound', 'sourceId', headId, reference('sourceId', 'supplyReturn'))?.id).toBe(headId);
    expect(supplyReference('Rate', 'processId', lineId)).toEqual({ source: 'processOutsource', id: lineId });
    expect(supplyReference('Receipt', 'warehouseId', headId)).toEqual({ source: 'basicWarehouse', id: headId });
  });

  it('采购候选按当前可见单头去重，关闭即失效，不改变历史 label 和控件值', async () => {
    const choices = [
      { value: lineId, label: '原采购 A', ...reference('purchaseId', 'fabricPurchase') },
      { value: '20', label: '原采购 B', ...reference('purchaseId', 'fabricPurchase') },
      { value: '21', label: '旧快照' },
    ];
    const before = JSON.stringify(choices);
    expect(selectOptions([{ ...choices[0], disabled: true, remaining: '10' }]))
      .toEqual([{ value: lineId, label: '原采购 A', disabled: true }]);
    const open = ref(true);
    const columns = scope.run(() => useSupplyColumns<SupplyOption>(() => choices,
      supplyBindings<SupplyOption>('FabricDelivery', ['purchaseId'], () => open.value,
        (item, key) => supplyReference('FabricDelivery', key, item.value, item)), 'list'))!;
    await settle();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/fabricPurchase/references', { view: 'list', ids: headId });
    const active = columns.value;
    expect(referenceText(active, choices[0])).toContain('fabricPurchase-' + headId);
    expect(referenceText(active, choices[2])).toBe('');
    open.value = false;
    expect(columns.value).toEqual([]);
    expect(referenceText(active, choices[1])).toBe('');
    expect(JSON.stringify(choices)).toBe(before);
  });

  it('同号收货与入库来自不同模块，逐行权限、列隐藏和源字段撤权均立即生效', async () => {
    const rows: SupplyRow[] = [
      { ...row, sourceId: headId, sourceType: 'RECEIPT', ...reference('sourceId', 'supplyReceipt') },
      { ...row, id: '11', sourceId: headId, sourceType: 'INBOUND', ...reference('sourceId', 'supplyInbound') },
    ];
    const visible = ref(true);
    const fromReceipt = ref(true);
    const columns = scope.run(() => useSupplyListReferences('FabricQuality', () => rows, key =>
      visible.value && key === 'sourceId', record => record.sourceType !== 'RECEIPT' || fromReceipt.value))!;
    await settle();
    expect(columns.value).toHaveLength(2);
    expect(columns.value.every(c => c.headerQuery === 'resize')).toBe(true);
    const original = columns.value;
    expect(referenceText(original, rows[0])).toContain('supplyReceipt-' + headId);
    expect(referenceText(original, rows[0])).not.toContain('supplyInbound-');
    expect(referenceText(original, rows[1])).toContain('supplyInbound-' + headId);
    fromReceipt.value = false;
    expect(referenceText(original, rows[0])).toBe('');
    user.denied.add('supplyInbound.ext_1');
    expect(referenceText(original, rows[1])).toBe('');
    expect(columns.value).toEqual([]);
    visible.value = false;
    user.denied.clear();
    expect(columns.value).toEqual([]);
  });
});
