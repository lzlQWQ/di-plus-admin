import { linePatch, type SourceLine } from '/@/api/business/product/label/label-model';
import type { SkuOption } from '/@/api/business/product/sku-model';
import { separateSources, useSelectedSources, useStandardSources } from '/@/components/business/product/sku/standard-sources';
import { computed, defineComponent, h, reactive, ref, type Component } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { useReferenceOptions, visibleOptions } from '/@/components/business/design/reference-options';
import CategoryTree from '/@/components/business/product/category-tree-select/index.vue';
import GeneratedPreview from '/@/views/business/product/size-part/components/generated-size-preview.vue';
import BarcodePicker from '/@/views/business/product/label/components/barcode-picker.vue';

type Lookup<Row> = {
  source: string | (() => string | undefined);
  rows: () => readonly Row[];
  enabled: () => boolean;
  id: (row: Row) => string | undefined;
};
const api = vi.hoisted(() => ({ categories: vi.fn(), barcodes: vi.fn() }));
const grants = reactive({ revoked: new Set<string>(), loading: false, failed: false });
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: <Row extends object>(lookup: Lookup<Row>) => ({
    loading: computed(() => grants.loading),
    failed: computed(() => grants.failed),
    columns: computed(() => {
      if (!lookup.enabled() || grants.loading || grants.failed) return [];
      const source = typeof lookup.source === 'function' ? lookup.source() : lookup.source;
      if (!source || grants.revoked.has(source)) return [];
      const keys = new Set(lookup.rows().map(lookup.id));
      const headerValue = (row: Row) => {
        const id = lookup.id(row);
        return id && keys.has(id) ? (id === '99' ? '0' : source + '/' + id) : '';
      };
      return [{ title: '数量', key: 'ref.' + source, headerValue, companyDisplay: (row: Row) => headerValue(row) || '—' }];
    }),
  }),
}));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: container('reference-values') }));
vi.mock('/@/components/framework/record-list/record-table.vue', async () => ({
  default: (await import('/@/test-utils/reference-layout')).recordTable('record-table'),
}));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [] }) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (action: string) => !grants.revoked.has(action),
    canViewField: (resource: string, field: string) => !grants.revoked.has(resource + '.' + field),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/api/business/product/barcode/barcode-api', () => ({ productBarcodeApi: { page: api.barcodes } }));
vi.mock('/@/components/business/product/catalog', () => ({
  useCatalogAccess: (kind: string) => ({
    title: '分类', label: (row: { name: string }) => row.name, view: () => true,
    can: () => !grants.revoked.has(kind), api: { queryList: api.categories },
  }),
}));

const cleanups: Array<() => void> = [];
beforeEach(() => {
  grants.revoked.clear();
  grants.loading = false;
  grants.failed = false;
});
afterEach(() => { while (cleanups.length) cleanups.pop()?.(); });

function mount(component: Component, props: Record<string, unknown>) {
  const root = node('root');
  const app = renderer.createApp(component, props);
  for (const name of ['a-modal', 'a-radio', 'a-form', 'a-form-item', 'a-button', 'a-tag', 'a-space', 'a-checkbox',
    'a-pagination', 'a-row', 'a-input', 'a-empty', 'a-alert', 'a-tree']) app.component(name, container(name));
  app.component('a-tree-select', defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => h('tree', attrs, ((attrs['tree-data'] ?? attrs.treeData) as object[]).flatMap((option) => slots.title?.(option) ?? []));
    },
  }));
  const vm = app.mount(root);
  cleanups.push(() => app.unmount());
  const find = (type: string) => all(root).find((item) => item.type === type)!;
  const column = (key: string) => find('record-table').props.columns.find((item: { key: string }) => item.key === 'ref.' + key);
  return { root, vm, find, column };
}

describe('产品引用从可见主键读取，保留目标原值', () => {
  it('只收集实际主键，丢弃分组根、数字、空白及重复项，权限切换和失败时立即隐藏', () => {
    const rows = [{ value: '0', children: [{ value: '99' }, { value: '99' }] }, { value: 99 }, { value: ' 99 ' },
      { value: '900719925474099997' }, { value: null }];
    expect(visibleOptions(rows)).toEqual([{ value: '99' }, { value: '900719925474099997' }]);
    const enabled = ref(true);
    const source = ref('productSize');
    const text = useReferenceOptions({ source: () => source.value, rows: () => rows, enabled: () => enabled.value, label: '尺码' });
    expect(text('99')).toBe('数量 0');
    expect(text(99)).toBeUndefined();
    expect(text('0')).toBeUndefined();
    expect(text('900719925474099997')).toContain('productSize/900719925474099997');
    grants.loading = true;
    expect(text('99')).toBeUndefined();
    grants.loading = false;
    grants.failed = true;
    expect(text('99')).toBeUndefined();
    grants.failed = false;
    source.value = 'productColor';
    expect(text('900719925474099997')).toContain('productColor/');
    enabled.value = false;
    expect(text('99')).toBeUndefined();
  });

  it('同名分类按实际主键展示，排除自身及子树，动态值不会成为标签或 change 的值', async () => {
    api.categories.mockResolvedValueOnce({ data: [
      { id: '1', name: '同名' }, { id: '2', name: '同名' }, { id: '3', parentId: '2', name: '子类' },
    ] });
    const change = vi.fn();
    const { root, find } = mount(CategoryTree, { color: true, value: '1', excludeId: '2', onChange: change });
    await settle();
    const tree = find('tree');
    expect(content(root)).not.toContain('productColorCategory/');
    tree.props.onDropdownVisibleChange(true);
    await settle();
    expect(content(root)).toContain('productColorCategory/1');
    expect(content(root)).not.toContain('productColorCategory/2');
    expect(content(root)).not.toContain('productColorCategory/3');
    expect((tree.props['tree-data'] ?? tree.props.treeData)[0].title).toBe('同名');
    expect(find('reference-values').props.id).toBe('1');
    tree.props.onChange('2');
    expect(change).not.toHaveBeenCalled();
    tree.props.onChange('1');
    expect(change).toHaveBeenCalledExactlyOnceWith('1');
    grants.revoked.add('productColorCategory');
    await settle();
    expect(content(root)).not.toContain('productColorCategory/');
    expect(find('reference-values').props.enabled).toBe(false);
  });

  it('未载入的历史分类名称只作提示，不用名称请求同名档案', async () => {
    api.categories.mockResolvedValueOnce({ data: [{ id: '1', name: '原分类' }] });
    const { find } = mount(CategoryTree, { value: '5', historicalLabel: '原分类' });
    await settle();
    expect(find('tree').props.placeholder).toBe('原分类');
    expect(find('tree').props.value).toBeUndefined();
    expect(find('reference-values').props.enabled).toBe(false);
  });

  it('标准色、尺码与品牌各自取真实档案键，款内行号、同名手工值和旧选项不补位', () => {
    const mapped: SkuOption = {
      itemId: '6', itemColorId: '701', itemSizeId: '702', itemBrandId: '703',
      colorName: '蓝', sizeName: 'M', brandName: '甲', colorId: '901', sizeId: '902', brandId: '903',
    };
    const manual: SkuOption = { itemId: '6', itemColorId: '901', itemSizeId: '902', colorName: '蓝', sizeName: 'M' };
    const projection = useStandardSources<SkuOption>({
      rows: () => [mapped, manual], read: (key) => !grants.revoked.has(key), ids: (row) => row, enabled: () => true,
    });
    expect(projection.description(mapped)).toBe('数量 productColor/901 · 数量 productSize/902 · 数量 productBrand/903');
    expect(projection.description(manual)).toBe('');
    grants.revoked.add('colorName');
    grants.revoked.add('productSize');
    expect(projection.description(mapped)).toBe('数量 productBrand/903');
    const selected = useSelectedSources();
    const draft = selected.select(mapped);
    expect(selected.sources.value).toEqual({ colorId: '901', sizeId: '902', brandId: '903' });
    expect(draft).toMatchObject({ itemColorId: '701', itemSizeId: '702', itemBrandId: '703' });
    for (const field of ['colorId', 'sizeId', 'brandId']) expect(draft).not.toHaveProperty(field);
    selected.select(manual);
    expect(selected.sources.value.colorId).toBeUndefined();
    expect(selected.sources.value.sizeId).toBeUndefined();
    expect(selected.sources.value.brandId).toBeUndefined();
  });

  it('预览按尺码真实键与映射后的部位主键取值，草稿行不推断主键，回填只提交原变化键', async () => {
    const a = { key: 'k1', rowKey: 'draft-1', sizeId: '900719925474099997', part: '袖', size: 'M', before: null, after: '5', status: '补空' };
    const b = { ...a, key: 'k2', rowKey: 'server-row' };
    const apply = vi.fn();
    const { column, root } = mount(GeneratedPreview, { enabled: true, base: 'M', changes: [a, b], detailSkip: false,
      partIds: new Map([['server-row', '100']]), onApply: apply });
    // 表格挂载后才通知当前可见列，未就绪时不得提前读取来源。
    await settle();
    expect(column('productSize').companyDisplay(a)).toBe('productSize/900719925474099997');
    expect(column('productSizePart').companyDisplay(a)).toBe('—');
    expect(column('productSizePart').companyDisplay(b)).toBe('productSizePart/100');
    grants.revoked.add('productSize');
    await settle();
    expect(column('productSize')).toBeUndefined();
    expect(column('productSizePart')).toBeDefined();
    await click(root, '仅补空值（2）');
    expect(apply).toHaveBeenCalledExactlyOnceWith(['k1', 'k2'], false);
  });

  it('条码按实际规格及标准档案主键展示，目标引用撤权后隐藏，保存只发业务字段', async () => {
    const row = { id: '710', itemId: '45', version: 4, barcode: '0123', itemCode: 'K1', colorName: '红', sizeName: '中',
      itemColorId: '541', itemSizeId: '542', colorId: '41', sizeId: '42', brandId: '43' };
    api.barcodes.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
    const choose = vi.fn();
    const { vm, root, column } = mount(BarcodePicker, { lines: [], onChoose: choose });
    (vm as unknown as { showModal: () => void }).showModal();
    await settle();
    expect(column('productBarcode').companyDisplay(row)).toBe('productBarcode/710');
    expect(column('productColor').companyDisplay(row)).toBe('productColor/41');
    expect(column('productSize').companyDisplay(row)).toBe('productSize/42');
    expect(column('productBrand')).toBeUndefined();
    grants.revoked.add('productLabelLine.colorName');
    await settle();
    expect(column('productColor')).toBeUndefined();
    expect(column('productSize')).toBeDefined();
    grants.revoked.clear();
    grants.revoked.add('productLabelLine.skuId');
    await settle();
    expect(column('productBarcode')).toBeUndefined();
    expect(column('productColor')).toBeUndefined();
    expect(column('productSize')).toBeUndefined();
    grants.revoked.clear();
    await settle();
    await click(root, '选入本页未选条码');
    expect(choose).toHaveBeenCalledExactlyOnceWith([{ skuId: '710', skuVersion: 4, barcode: '0123', quantity: 1,
      itemCode: 'K1', colorName: '红', sizeName: '中', colorId: '41', sizeId: '42' }]);
    const { draft } = separateSources(choose.mock.calls[0][0][0] as SourceLine);
    expect(draft).not.toHaveProperty('colorId');
    expect(draft).not.toHaveProperty('sizeId');
    expect(linePatch([draft], [], () => false)).toEqual([{ skuId: '710', skuVersion: 4, quantity: 1 }]);
  });
});
