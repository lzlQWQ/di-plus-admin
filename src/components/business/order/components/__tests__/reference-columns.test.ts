import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, reactive, ref } from 'vue';
import { all, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Line, SheetRow } from '/@/api/business/order/order-api';
import { itemSource, useLineItems, useOrderColumns, useSheetColumns } from '../../reference-columns';
import ItemPicker from '../../item-picker.vue';

const denied = reactive(new Set<string>());
const loading = ref(false);
const failed = ref(false);
const page = vi.fn();
type Binding = {
  source: () => string | undefined;
  slot: string;
  view: string;
  rows: () => readonly unknown[];
  id: (row: unknown) => string | undefined;
  enabled: () => boolean;
};
const bindings: Binding[] = [];
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true, hasPermission: (key: string) => !denied.has(key),
    canViewField: (source: string, key: string) => !denied.has(source + '.' + key),
  }),
}));
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields(options: Binding) {
    bindings.push(options);
    const display = (row: unknown) => options.id(row) ? options.source() + '·' + options.id(row) : '—';
    const columns = computed(() => [{
      key: options.slot, dataIndex: options.slot, title: '来源字段', width: 128, headerValue: display, companyDisplay: display,
    }]);
    return { columns, loading, failed, reload: vi.fn() };
  },
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { page: (q: unknown) => page(q) } }));
vi.mock('/@/api/business/material/item/item-api', () => ({
  materialItemApi: { queryPage: (q: unknown) => page(q) }, materialAccessoryApi: { queryPage: (q: unknown) => page(q) },
}));
vi.mock('/@/api/business/order/order-api', () => ({ isFabric: (kind: string) => kind.startsWith('fabric') }));

const linked = (source: string) => bindings.filter(b => b.source() === source && b.enabled())
  .flatMap(b => b.rows().map(row => b.id(row)).filter(Boolean));
beforeEach(() => {
  denied.clear();
  bindings.length = 0;
  loading.value = failed.value = false;
  page.mockReset();
});
afterEach(() => { vi.useRealTimers(); });

describe('订单引用按实际主键只读展示', () => {
  it.each([
    ['productionOrder', 'productItem'],
    ['fabricPurchase', 'materialItem'],
    ['fabricRequisition', 'materialItem'],
    ['accessoryPurchase', 'materialAccessory'],
    ['accessoryRequisition', 'materialAccessory'],
  ] as const)('%s 使用 %s，行键、历史编码和手填名称均不能取代档案键', (kind, source) => {
    const rows: Line[] = [
      { id: '1', itemId: '912345678901234567', itemCode: 'OLD', sizeName: 'M' },
      { id: '2', itemCode: '912345678901234567', sizeName: 'M' },
    ];
    const before = JSON.stringify(rows);
    const fields = useLineItems(kind, () => rows, row => row.itemId, () => true);
    expect(itemSource(kind)).toBe(source);
    expect(linked(source)).toEqual(['912345678901234567']);
    expect(fields.value[0].companyDisplay(rows[0])).toBe(source + '·912345678901234567');
    expect(fields.value[0].companyDisplay(rows[1])).toBe('—');
    expect(JSON.stringify(rows)).toBe(before);
    denied.add(kind + 'Line.itemId');
    expect(fields.value).toEqual([]);
    expect(linked(source)).toEqual([]);
    denied.clear();
    denied.add(source + '.name');
    expect(fields.value).toEqual([]);
    denied.clear();
    denied.add(kind + '.lines');
    expect(fields.value).toEqual([]);
  });

  it('混合 BOM 对同号面辅料分开批读，类别为空不查，缺父级或分类权限不残留', () => {
    const rows: SheetRow[] = [
      { id: '1', itemId: '77', childItemId: '90', materialId: '81', accessoryFlag: false },
      { id: '2', itemId: '77', materialId: '81', accessoryFlag: true },
      { id: '3', itemCode: '77', materialId: '83' },
    ];
    const enabled = ref(true);
    const columns = useSheetColumns(() => rows, row => row, () => 'productionBom', key => !denied.has(key), () => enabled.value);
    expect(linked('materialItem')).toEqual(['81']);
    expect(linked('materialAccessory')).toEqual(['81']);
    expect(linked('productItem')).toEqual(['77', '77', '90']);
    const fabric = columns.value.find(col => col.key === 'fabric')!;
    expect(rows.map(row => fabric.companyDisplay(row))).toEqual(['materialItem·81', '—', '—']);
    denied.add('accessoryFlag');
    expect(linked('materialItem')).toEqual([]);
    expect(linked('materialAccessory')).toEqual([]);
    expect(fabric.companyDisplay(rows[0])).toBe('—');
    denied.clear();
    denied.add('productionOrder.productionBom');
    expect(columns.value).toEqual([]);
    denied.clear();
    enabled.value = false;
    expect(columns.value).toEqual([]);
  });

  it('销售规格只提交 SKU 键，校验条码、款号及规格授权，隐藏加载中和失败的旧值', () => {
    const rows = [{ id: '61', skuId: '92' }];
    const fields = useOrderColumns({
      source: 'productBarcode', label: '款号', slot: 'sku', rows: () => rows, id: row => row.skuId, enabled: () => true,
    });
    expect(linked('productBarcode')).toEqual(['92']);
    for (const grant of ['product:barcode:query', 'product:item:query', 'productItem.skus']) {
      denied.add(grant);
      expect(fields.value).toEqual([]);
      expect(linked('productBarcode')).toEqual([]);
      denied.clear();
    }
    loading.value = true;
    expect(fields.value).toEqual([]);
    loading.value = false;
    failed.value = true;
    expect(fields.value).toEqual([]);
    failed.value = false;
    expect(fields.value[0].companyDisplay(rows[0])).toBe('productBarcode·92');
  });

  it('打开物料选择器展示可见候选与已选项，保持供应商筛选、历史标签和原 pick 事件', async () => {
    vi.useFakeTimers();
    const root = node('root');
    const picked = vi.fn();
    const app = renderer.createApp(ItemPicker, {
      kind: 'accessoryPurchase', value: '90', label: '存档标签', disabled: false,
      showCode: true, showName: true, supplyArchiveId: '58', onPick: picked,
    });
    app.component('a-select', defineComponent({
      inheritAttrs: false,
      setup: (_, { attrs, slots }) => () => h('select', attrs,
        (attrs.options as { value: string; label: string }[]).flatMap(option => slots.option?.(option) ?? [])),
    }));
    page.mockResolvedValue({ data: { total: 1, list: [{ id: '17', code: 'A001', name: '拉链' }] } });
    app.mount(root);
    const select = () => all(root).find(row => row.type === 'select')!.props;
    expect(linked('materialAccessory')).toEqual([]);
    select().onDropdownVisibleChange(true);
    await vi.advanceTimersByTimeAsync(190);
    await settle();
    expect(page).toHaveBeenCalledWith(expect.objectContaining({ supplyArchiveId: '58', disabledFlag: false }));
    expect(linked('materialAccessory')).toEqual(['90', '17']);
    expect(content(root)).toContain('materialAccessory·17');
    expect(select().value).toBe('90');
    expect(select().options.map((row: { label: string }) => row.label)).toEqual(['存档标签', 'A001 · 拉链']);
    select().onSelect('90');
    expect(picked).not.toHaveBeenCalled();
    select().onSelect('17');
    expect(picked).toHaveBeenCalledWith('17', 'A001', '拉链');
    select().onDropdownVisibleChange(false);
    await settle();
    expect(linked('materialAccessory')).toEqual([]);
    expect(content(root)).not.toContain('materialAccessory·17');
    app.unmount();
  });
});
