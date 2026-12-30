import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref, shallowRef } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Item, Sku } from '/@/api/business/product/item/item-model';
import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
import { skuReferenceColumns } from '../components/variant-reference';
import SkuScope from '../components/sku-scope.vue';

const api = vi.hoisted(() => ({
  generate: vi.fn(), prices: vi.fn(), queryOptions: vi.fn(), validate: vi.fn(),
  reset: vi.fn(), restore: vi.fn(), success: vi.fn(),
}));
const rights = reactive({ hidden: new Set<string>(), active: true, allowed: true, blocked: false });
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: api }));
vi.mock('/@/api/business/product/brand/brand-api', () => ({ productBrandApi: api }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}), isCurrentSession: () => rights.active, isStaleSessionError: () => false, readSaveFailure: (error: unknown) => error,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (key: string) => !rights.hidden.has(key),
    canViewField: (resource: string, key: string) => !rights.hidden.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !rights.hidden.has(resource + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { success: api.success } }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: defineComponent({
  emits: ['update:open'],
  setup: (_, { attrs, slots, expose, emit }) => {
    expose({ resetChanges: api.reset, captureScroll: () => api.restore });
    return () => h('panel', attrs, [...slots.default!(), ...slots.footer!({ close: () => emit('update:open', false) })]);
  },
}) }));
vi.mock('/@/components/business/product/sku/create-fields.vue', () => ({ default: defineComponent({
  setup(_, { expose }) {
    expose({ validate: api.validate });
    return () => h('create-fields');
  },
}) }));

const red = { id: '9223372036854775801', code: 'R', name: '红', disabledFlag: false, sortOrder: 1 };
const blue = { ...red, id: '22', code: 'B', name: '蓝' };
const small = { id: '31', code: 'S', name: '小', outPrice: '0.0000', disabledFlag: false, sortOrder: 1 };
const large = { ...small, id: '32', code: 'L', name: '大', outPrice: undefined };
const sku: Sku = {
  id: '9223372036854775803', version: 0, itemColorId: red.id, itemSizeId: small.id,
  barcode: '001', priceApprovedFlag: false, outPrice: '5.00', tagPrice: '8', costPrice: '0',
};
const base: Item = {
  id: '9223372036854775804', version: 3, disabledFlag: false, splitBrandFlag: false, skuScopeSupported: true,
  colors: [red, blue], sizes: [small, large], skus: [], outPrice: '12',
};
let dispose: () => void;
afterEach(() => dispose?.());
beforeEach(() => {
  vi.clearAllMocks();
  rights.hidden.clear();
  rights.active = rights.allowed = true;
  rights.blocked = false;
  api.queryOptions.mockReset().mockResolvedValue({ data: [] });
  api.generate.mockReset().mockResolvedValue({ data: 1 });
  api.prices.mockReset().mockResolvedValue({ data: 1 });
  api.validate.mockReset().mockReturnValue({ rowExtensions: { ext_note: ['A'] } });
});

async function mount(mode: 'generate' | 'price', changes: Partial<Item> = {}, initial: Sku[] = []) {
  const root = node('root');
  const item = reactive({ ...base, ...changes });
  const current = shallowRef<Item>(item);
  const refreshSaved = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);
  function rebind(next: Item) {
    refreshSaved.mockImplementationOnce(async () => {
      rights.blocked = true;
      await settle();
      current.value = next;
      await settle();
      rights.blocked = false;
      await settle();
      return true;
    });
  }
  const close = vi.fn();
  const app = renderer.createApp(defineComponent({
    setup: () => () => h(SkuScope, {
      mode, item: current.value, initial, allowed: rights.allowed, blocked: rights.blocked, refreshSaved, onClose: close,
    }),
  }));
  for (const name of ['space', 'button', 'input', 'select', 'alert', 'empty', 'pagination', 'tag']) app.component('a-' + name, container(name));
  app.component('a-table', defineComponent({
    setup: (_, { attrs, slots }) => () => {
      const columns = attrs.columns as object[];
      return h('table', attrs, [
        ...columns.flatMap((column) => slots.headerCell?.({ column }) || []),
        ...(attrs.dataSource as object[]).map((record) => h('tr', {}, columns.flatMap((column) => slots.bodyCell?.({ column, record }) || []))),
      ]);
    },
  }));
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find((entry) => entry.type === type)!.props;
  const table = () => find('table');
  const select = async (...ids: string[]) => { table()['row-selection'].onChange(ids); await settle(); };
  const codes = () => all(root).filter((entry) => entry.type === 'input' && entry.props['aria-label']?.endsWith('外部条码'));
  const confirm = () => all(root).find((entry) => entry.type === 'button' && content(entry).includes('确认'))!.props;
  return { item, root, close, table, select, confirm, find, codes, rebind, refreshSaved };
}

describe('款号内按组合生成', () => {
  it.each(['generate', 'price'] as const)('%s 按款内行关联标准色码，撤权不泄露来源值', async (mode) => {
    const { table } = await mount(mode, {
      colors: [{ ...red, colorId: '9223372036854775807' }], sizes: [{ ...small, sizeId: '9223372036854775806' }],
      skus: mode === 'price' ? [sku] : [],
    });
    const row = table().dataSource[0];
    const find = (slot: string) => table().columns.find((entry: { dataIndex: string }) => entry.dataIndex === 'ref.' + slot + '.list');
    expect(find('color').companyDisplay(row)).toBe('颜色 #9223372036854775807');
    expect(find('size').companyDisplay(row)).toBe('尺码 #9223372036854775806');
    const styleFields = table().columns.filter((entry: { owner?: string }) => entry.owner === 'productItem');
    if (mode === 'price') {
      expect(styleFields).toHaveLength(1);
      expect(styleFields[0]).toMatchObject({ title: '款号·测试', dataIndex: 'reference.sku.productItem.ext_test', source: 'productBarcode' });
      expect(styleFields[0].companyDisplay(row)).toBe('款号 #' + sku.id);
    } else expect(styleFields).toEqual([]);
    expect(row.combination).toEqual(expect.objectContaining({ itemSizeId: small.id, itemColorId: red.id }));
    expect(row.combination).not.toHaveProperty('sizeId');
    expect(row.combination).not.toHaveProperty('colorId');
    rights.hidden.add('productItem.colors');
    await settle();
    expect(find('color')).toBeUndefined();
    expect(find('size')).toBeDefined();
  });
  it('条码与价格仅合并同归属同编码字段，同名不同字段与不同归属分开，查排值取当前行', () => {
    function field(owner: string, fieldCode: string, target: string): ReferenceColumn<string> {
      return {
        owner, fieldCode, fieldLabel: '相同标题', dataIndex: target, key: target, title: target + '·相同标题', width: 168,
        reference: true, headerQuery: 'resize', headerValue: (row) => row === target ? '0' : '', companyDisplay: () => '—',
      };
    }
    const fields = skuReferenceColumns([
      field('productItem', 'ext_a', '条码'), field('productItem', 'ext_a', '价格'),
      field('productItem', 'ext_b', '条码'), field('productBrand', 'ext_a', '品牌'),
    ]);
    expect(fields.map((column) => column.key)).toEqual([
      'reference.sku.productItem.ext_a', 'reference.sku.productItem.ext_b', 'reference.sku.productBrand.ext_a',
    ]);
    expect(fields[0].title).toBe('款号·相同标题');
    expect(fields[0].headerValue('条码')).toBe('0');
    expect(fields[0].companyDisplay('价格')).toBe('0');
    expect(fields[0].companyDisplay('其他')).toBe('—');
    expect(fields[0].headerValue('其他')).toBe('');
  });
  it('同一列只按有效规格取得授权值，条码撤权后只剩真实价格，未定价行不借用默认价', async () => {
    const blank = { itemColorId: red.id, itemSizeId: large.id, id: '82', version: 1, priceApprovedFlag: false };
    const { table } = await mount('price', { skus: [
      sku, blank, { ...blank, id: '83', itemColorId: blue.id, outPrice: '0' },
      { ...blank, id: '84', itemColorId: blue.id, itemSizeId: small.id, priceApprovedFlag: true },
    ] });
    const fields = () => table().columns.filter((entry: { owner: string }) => entry.owner === 'productItem');
    const text = () => table().dataSource.map((row: object) => fields()[0].companyDisplay(row));
    expect(fields()).toHaveLength(1);
    expect(text()).toEqual(['款号 #' + sku.id, '—', '款号 #83', '款号 #84']);
    rights.hidden.add('product:barcode:query');
    await settle();
    expect(fields()).toHaveLength(1);
    expect(fields()[0].source).toBe('productPrice');
    expect(text()).toEqual(['款号 #' + sku.id, '—', '款号 #83', '款号 #84']);
    rights.hidden.add('product:price:query');
    await settle();
    expect(fields()).toHaveLength(0);
  });
  it('只显示缺失原款。停用行占用，子款不占用，自动和手填混合时其他行不生成', async () => {
    const { root, codes, select, table, confirm, close, item, rebind, refreshSaved, find } = await mount('generate', {
      colors: [red, blue, { ...blue, id: '23', disabledFlag: true }],
      sizes: [small, large, { ...large, id: '33', disabledFlag: true }],
      skus: [{ ...sku, disabledFlag: true }, { ...sku, id: '82', itemColorId: blue.id, subItemCode: '01' }],
    });
    const rows = table().dataSource;
    expect(rows).toHaveLength(3);
    expect(confirm().disabled).toBe(true);
    await select(rows[0].id, rows[1].id);
    expect(codes()[2].props.disabled).toBe(true);
    codes()[0].props['onUpdate:value']('001');
    await settle();
    expect(confirm().disabled).toBe(true);
    expect(findMessage(root)).toContain('重复');
    codes()[0].props['onUpdate:value'](' 0004 ');
    await settle();
    expect(content(root)).toContain('自动发号 1 条，外部条码 1 条');
    api.generate.mockResolvedValueOnce({ data: 2 });
    const skus = [...item.skus!,
      { ...sku, id: '700', itemSizeId: large.id, barcode: '0004' },
      { ...sku, id: '701', itemColorId: blue.id, barcode: 'AUTO42' }];
    rebind({ ...item, version: 17, skus });
    await click(root, '确认生成（2）');
    expect(api.generate).toHaveBeenCalledWith({
      id: base.id, version: 3,
      skuCombinations: [{ itemColorId: red.id, itemSizeId: large.id }, { itemColorId: blue.id, itemSizeId: small.id }],
    }, [{ itemColorId: red.id, itemSizeId: large.id, barcode: '0004' }], { ext_note: ['A'] }, undefined);
    expect(close).not.toHaveBeenCalled();
    expect(refreshSaved).toHaveBeenCalledOnce();
    expect(api.reset).toHaveBeenCalledOnce();
    expect(api.restore).toHaveBeenCalledOnce();
    expect(find('panel').draft.manual).toEqual({});
    expect(content(root)).toContain('已生成 · AUTO42');
    expect(codes()).toHaveLength(1);
    expect(table()['row-selection'].selectedRowKeys).toEqual([rows[0].id, rows[1].id]);
    expect(confirm().disabled).toBe(true);
    await confirm().onClick();
    expect(api.generate).toHaveBeenCalledOnce();
    await select(rows[2].id);
    rebind({ ...item, version: 24, skus: [...skus, { ...sku, id: '702', itemColorId: blue.id, itemSizeId: large.id, barcode: 'AUTO43' }] });
    await click(root, '确认生成（1）');
    expect(api.generate.mock.calls[1][0]).toEqual({
      id: base.id, version: 17, skuCombinations: [{ itemColorId: blue.id, itemSizeId: large.id }],
    });
    expect(api.generate.mock.calls[1][1]).toBeUndefined();
    expect(api.reset).toHaveBeenCalledTimes(2);
    expect(close).not.toHaveBeenCalled();
    await click(root, '关闭');
    expect(close).toHaveBeenCalledExactlyOnceWith(false);
  });
  it('只用可选品牌，跨筛选勾选须复核，品牌关系和品牌档案主键不能混用', async () => {
    api.queryOptions.mockResolvedValue({ data: [{ value: '10', label: 'A' }, { value: '20', label: 'B' }] });
    const { root, find, table, confirm } = await mount('generate', {
      splitBrandFlag: true, colors: [red], sizes: [small],
      brands: [{ id: '50', brandId: '10', primaryFlag: true }, { id: '60', brandId: '20', primaryFlag: false },
        { id: '70', brandId: '30', primaryFlag: false }],
    });
    expect(table().dataSource).toHaveLength(2);
    expect(find('select').options[0].reference).toContain('品牌 #10');
    const brand = table().columns.find((entry: { dataIndex: string }) => entry.dataIndex === 'ref.brand.list');
    expect(brand.companyDisplay(table().dataSource[1])).toBe('品牌 #20');
    find('select')['onUpdate:value']('50');
    await settle();
    await click(root, '全选当前结果（1）');
    find('select')['onUpdate:value']('60');
    await settle();
    await click(root, '全选当前结果（1）');
    expect(confirm().disabled).toBe(true);
    expect(findMessage(root)).toContain('不在当前筛选内');
    await click(root, '查看已选（2）');
    await click(root, '确认生成（2）');
    expect(api.generate.mock.calls[0][3]).toEqual(['50', '60']);
    expect(api.generate.mock.calls[0][0].skuCombinations).toEqual([
      { itemColorId: red.id, itemSizeId: small.id, itemBrandId: '50' },
      { itemColorId: red.id, itemSizeId: small.id, itemBrandId: '60' },
    ]);
  });
  it('跨页手填外码未勾选时可从筛选结果直接定位，清空后才允许生成其他行', async () => {
    const sizes = Array.from({ length: 65 }, (_, i) => ({ ...small, id: '2' + i, code: 'S' + i, name: '码' + i }));
    const { root, table, select, codes, find, confirm, item, rebind } = await mount('generate', { colors: [red], sizes });
    find('pagination').onChange(1, 20);
    await settle();
    const first = table().dataSource[0].id;
    await select(first);
    find('pagination').onChange(3, 20);
    await settle();
    const target = table().dataSource[0].id;
    await select(first, target);
    codes()[0].props['onUpdate:value']('0030');
    await select(first);
    find('input')['onUpdate:value']('S0');
    await settle();
    expect(table().dataSource).toHaveLength(1);
    expect(confirm().disabled).toBe(true);
    await click(root, '定位外码');
    expect(table().dataSource[0].id).toBe(target);
    await select(first, target);
    expect(codes()[0].props.value).toBe('0030');
    codes()[0].props['onUpdate:value']('');
    await select(first);
    const tableNode = all(root).find(el => el.type === 'table');
    rebind({ ...item, version: 4, skus: [{ ...sku, itemSizeId: sizes[0].id }] });
    await click(root, '确认生成（1）');
    expect(api.generate.mock.calls[0][0].skuCombinations).toEqual([{ itemColorId: red.id, itemSizeId: sizes[0].id }]);
    expect(api.generate.mock.calls[0][1]).toBeUndefined();
    expect(all(root).find(el => el.type === 'table')).toBe(tableNode);
    expect(find('pagination').current).toBe(3);
    expect(table().dataSource[0].id).toBe(target);
  });
  it('品牌加载失败不可提交，可重读。不可查看的价格不进入预览及表头', async () => {
    rights.hidden.add('product:price:query');
    api.queryOptions.mockRejectedValueOnce({}).mockResolvedValueOnce({ data: [{ value: '30', label: 'C' }] });
    const { root, table, confirm } = await mount('generate', {
      splitBrandFlag: true, brands: [{ id: '70', brandId: '30', primaryFlag: true }],
    });
    expect(confirm().disabled).toBe(true);
    await click(root, '重新读取');
    expect(table().dataSource).toHaveLength(4);
    expect(table().dataSource[0].prices).toEqual({});
    expect(table().columns.map((column: {dataIndex:string}) => column.dataIndex)).not.toContain('outPrice');
  });
  it('外码冲突、动态字段失败、权限撤销和会话切换均阻断提交', async () => {
    const { root, codes, table, select, confirm } = await mount('generate');
    const ids = table().dataSource.map((row: {id:string}) => row.id);
    await select(ids[0], ids[1]);
    codes()[0].props['onUpdate:value']('AbC');
    codes()[1].props['onUpdate:value']('abc');
    await settle();
    expect(confirm().disabled).toBe(true);
    codes()[1].props['onUpdate:value']('');
    await select(ids[1]);
    expect(findMessage(root)).toContain('手填外码');
    await select(ids[0]);
    api.validate.mockReturnValueOnce(undefined);
    await confirm().onClick();
    rights.active = false;
    await confirm().onClick();
    rights.active = true;
    rights.allowed = false;
    await settle();
    await confirm().onClick();
    expect(api.generate).not.toHaveBeenCalled();
  });
  it('已生成但回读未包含本次组合时保留窗口，禁再次发号', async () => {
    const { item, root, select, table, confirm, close, rebind } = await mount('generate');
    await select(table().dataSource[0].id);
    rebind({ ...item, version: 11, skus: [{ ...sku, itemSizeId: large.id }] });
    expect(await confirm().onClick()).toBe(false);
    await settle();
    expect(findMessage(root)).toContain('已保存');
    expect(close).not.toHaveBeenCalled();
    expect(confirm().disabled).toBe(true);
    await confirm().onClick();
    expect(api.generate).toHaveBeenCalledOnce();
    expect(api.reset).not.toHaveBeenCalled();
  });
});

function findMessage(root: ReturnType<typeof node>) {
  return all(root).find((entry) => entry.type === 'alert')?.props.message;
}

describe('按所选未审规格更新价格', () => {
  it('更新后保留主表初选范围和筛选，仅以实际回读的版本继续处理剩余行', async () => {
    const second = { ...sku, id: '2', itemSizeId: large.id, version: 5 };
    const skus = [sku, second, { ...sku, id: '3', itemColorId: blue.id }];
    const { root, find, table, confirm, select, item, rebind, close } = await mount('price', { skus }, skus.slice(0, 2));
    await select(second.id);
    find('input')['onUpdate:value']('大');
    await settle();
    const saved = { ...second, version: 21, outPrice: '12.0000' };
    rebind({ ...item, version: 9, skus: [skus[2], saved, sku] });
    await click(root, '确认更新（1）');
    expect(find('input').value).toBe('大');
    expect(table().dataSource).toMatchObject([{ id: second.id, condition: '已更新', target: { version: 21 } }]);
    expect(table()['row-selection'].selectedRowKeys).toEqual([second.id]);
    expect(confirm().disabled).toBe(true);
    await click(root, '清除筛选与排序');
    expect(table().dataSource.map((entry: Sku) => entry.id)).toEqual([second.id, sku.id]);
    await select(sku.id);
    rebind({ ...item, version: 14, skus: [{ ...sku, version: 7, outPrice: '0' }, saved, skus[2]] });
    await click(root, '确认更新（1）');
    expect(api.prices.mock.calls.map(args => args[0])).toEqual([
      { id: base.id, version: 3, priceTargets: [{ id: second.id, version: 5 }] },
      { id: base.id, version: 9, priceTargets: [{ id: sku.id, version: 0 }] },
    ]);
    expect(api.reset).toHaveBeenCalledTimes(2);
    expect(api.restore).toHaveBeenCalledTimes(2);
    expect(close).not.toHaveBeenCalled();
  });
  it('父档版本未前进时保留窗口并明确已保存', async () => {
    const { root, confirm, close, refreshSaved } = await mount('price', { skus: [sku] }, [sku]);
    refreshSaved.mockResolvedValueOnce(true);
    await click(root, '确认更新（1）');
    expect(findMessage(root)).toContain('已保存');
    expect(close).not.toHaveBeenCalled();
    expect(confirm().disabled).toBe(true);
    await confirm().onClick();
    expect(api.prices).toHaveBeenCalledOnce();
    expect(api.reset).not.toHaveBeenCalled();
  });
  it('父档已刷新但定价目标仍是旧版本时不解锁，只有主动关闭才通知补刷', async () => {
    const { root, item, rebind, confirm, close, find } = await mount('price', { skus: [sku] }, [sku]);
    rebind({ ...item, version: 4 });
    await click(root, '确认更新（1）');
    expect(findMessage(root)).toContain('已保存');
    expect(find('panel').dirty).toBe(false);
    expect(confirm().disabled).toBe(true);
    expect(close).not.toHaveBeenCalled();
    await click(root, '关闭');
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
    expect(api.reset).not.toHaveBeenCalled();
  });
  it('价格更新成功但重新读取失败时只提示核对，不允许重发或自动退出', async () => {
    const { root, confirm, close, refreshSaved } = await mount('price', { skus: [sku] }, [sku]);
    refreshSaved.mockRejectedValueOnce(new Error('读取超时'));
    expect(await confirm().onClick()).toBe(false);
    await settle();
    expect(findMessage(root)).toContain('已保存');
    expect(close).not.toHaveBeenCalled();
    expect(confirm().disabled).toBe(true);
    await confirm().onClick();
    expect(api.prices).toHaveBeenCalledOnce();
    expect(api.reset).not.toHaveBeenCalled();
  });
  it('回读阶段即便重复点击也不重复定价，撤权立即收起明细，迟到响应不能回填', async () => {
    const { root, confirm, close, refreshSaved } = await mount('price', { skus: [sku] }, [sku]);
    let release!: (confirmed: boolean) => void;
    refreshSaved.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const first = confirm().onClick();
    await settle();
    expect(refreshSaved).toHaveBeenCalledOnce();
    expect(confirm().disabled).toBe(true);
    await confirm().onClick();
    rights.allowed = false;
    await settle();
    release(true);
    await first;
    await settle();
    expect(all(root).find(el => el.type === 'table')).toBeUndefined();
    expect(findMessage(root)).toContain('已保存');
    expect(api.prices).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    expect(api.reset).not.toHaveBeenCalled();
    await click(root, '关闭');
    expect(close).toHaveBeenCalledExactlyOnceWith(false);
  });
  it('继承明确勾选，逐行禁用子款、审价、无权限及等价行，零价生效，缺价保留', async () => {
    rights.hidden.add('productPriceCreate.outPrice');
    const skus = [sku, { ...sku, id: '2', priceApprovedFlag: true }, { ...sku, id: '3', subItemCode: '01' },
      { ...sku, id: '4', tagPrice: undefined, outPrice: undefined, costPrice: undefined },
      { ...sku, id: '5', outPrice: '0' }, { ...sku, id: '6', itemSizeId: large.id }];
    const { root, table } = await mount('price', { skus }, skus.slice(0, 5));
    expect(table().dataSource).toHaveLength(5);
    expect(table()['row-selection'].selectedRowKeys).toEqual([sku.id]);
    for (const row of table().dataSource.slice(1)) expect(table()['row-selection'].getCheckboxProps(row).disabled).toBe(true);
    expect(content(root)).toContain('5 → 0');
    expect(content(root)).toContain('款码价');
    expect(content(root)).toContain('缺价，保留原值');
    expect(content(root)).toContain('覆盖已有价格 1 项');
    expect(content(root)).toContain('缺少首次定价权限');
    await click(root, '确认更新（1）');
    expect(api.prices).toHaveBeenCalledWith({ id: base.id, version: 3, priceTargets: [{ id: sku.id, version: 0 }] });
  });
  it('主表未勾选时默认空选，手选后免传其他行，资料换版后禁止提交', async () => {
    const { table, select, confirm, item } = await mount('price', { skus: [sku, { ...sku, id: '2', itemSizeId: large.id }] });
    expect(confirm().disabled).toBe(true);
    expect(table().dataSource[1].prices.outPrice.after).toBe('12');
    await select('2');
    expect(confirm().disabled).toBe(false);
    item.version++;
    await settle();
    await confirm().onClick();
    expect(api.prices).not.toHaveBeenCalled();
  });
  it('正在提交或保存结果未知不允许重复写入', async () => {
    api.prices.mockRejectedValueOnce({ code: 30038 });
    const { confirm, root } = await mount('price', { skus: [sku] }, [sku]);
    const pending = confirm().onClick();
    await confirm().onClick();
    await pending;
    await settle();
    expect(confirm().disabled).toBe(true);
    await confirm().onClick();
    expect(api.prices).toHaveBeenCalledOnce();
    expect(findMessage(root)).toContain('保存结果需要核对');
  });
});
