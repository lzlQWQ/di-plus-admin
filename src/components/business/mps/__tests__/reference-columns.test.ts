import { describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import type { ReferenceOptions } from '/@/components/business/design/reference-fields';
import { noticeDocuments, physicalDocument, physicalDocumentId, useProductionReferences } from '../reference-columns';

vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: (options: ReferenceOptions<string>) => ({
    columns: computed(() => {
      const source = typeof options.source === 'function' ? options.source() : options.source;
      if (!source || !options.enabled()) return [];
      const allowed = new Set(options.rows().map(options.id));
      return [{
        key: options.slot,
        title: [options.label, source, options.view].join('/'),
        headerValue: (id: string) => allowed.has(id) && id !== '13' ? source + '/' + id : '',
      }];
    }),
  }),
}));

describe('生产、领料与质检引用', () => {
  it.each([
    ['FabricPurchase', 'fabricPurchase'],
    ['AccessoryPurchase', 'accessoryPurchase'],
    ['OrderColor', 'productionOrder'],
    ['MpsLine', 'mpsOrder'],
  ])('%s 仅使用经过授权的单据键，缺失时不回退到明细键', (type, source) => {
    expect(physicalDocument(type)).toBe(source);
    expect(physicalDocumentId(type, { sourceId: '502' })).toBeUndefined();
    expect(physicalDocumentId(type, { sourceId: '502', sourceDocumentId: '999' })).toBe('999');
  });

  it.each([
    ['FabricDelivery', 'supplyFabricDelivery'],
    ['AccessoryDelivery', 'supplyAccessoryDelivery'],
    ['FabricQuality', 'supplyFabricQuality'],
    ['AccessoryQuality', 'supplyAccessoryQuality'],
    ['Inbound', 'supplyInbound'],
  ])('%s 直接使用来源单据键', (type, source) => {
    expect(physicalDocument(type)).toBe(source);
    expect(physicalDocumentId(type, { sourceId: '502', sourceDocumentId: '999' })).toBe('502');
  });

  it('手填和不认识的来源不猜测表头', () => {
    for (const type of [undefined, '', 'Manual', 'toString', '__proto__']) {
      expect(physicalDocument(type)).toBeUndefined();
      expect(physicalDocumentId(type, { sourceId: '502', sourceDocumentId: '999' })).toBeUndefined();
    }
  });

  it('前后节点分列，多个关联项按原顺序展示，撤权后旧列也不再显示', () => {
    const enabled = ref(true);
    const row = Object.freeze({ previous: Object.freeze(['37', '13', '15']), next: '12', previousName: '历史值' });
    const columns = useProductionReferences(() => [row], [
      { source: 'apsNode', label: '前置', slot: 'before', id: item => item.previous, enabled: () => enabled.value },
      { source: 'apsNode', label: '后续', slot: 'after', id: item => item.next, enabled: () => enabled.value },
    ], 'detail');
    const [before, after] = columns.value;
    expect(before.title).toBe('前置/apsNode/detail');
    expect(before.companyDisplay(row)).toBe('apsNode/37、—、apsNode/15');
    expect(after.headerValue(row)).toBe('apsNode/12');
    expect(before.companyDisplay({ previous: ['12'] })).toBe('—');
    expect(row.previousName).toBe('历史值');
    enabled.value = false;
    expect(columns.value).toEqual([]);
    expect(before.headerValue(row)).toBe('');
    expect(after.companyDisplay(row)).toBe('—');
  });

  it('同号跨来源切换按真实单据类型读，清空后不留前一单', () => {
    const kind = ref<keyof typeof noticeDocuments>('plan');
    const rows = ref([{ sourceId: '82' }]);
    const columns = useProductionReferences(() => rows.value, [
      { source: () => noticeDocuments[kind.value], label: '来源', slot: 'source', enabled: () => true, id: item => item.sourceId },
    ]);
    const value = () => columns.value[0].headerValue(rows.value[0]);
    expect(value()).toBe('materialPlan/82');
    kind.value = 'material';
    expect(value()).toBe('cooperationMaterial/82');
    kind.value = 'process';
    expect(value()).toBe('cooperationProcess/82');
    rows.value = [];
    expect(columns.value).toEqual([]);
  });
});
