import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Item, Sku } from '/@/api/business/product/item/item-model';
import SkuScope from '../components/sku-scope.vue';

const api = vi.hoisted(() => ({ generate: vi.fn(), prices: vi.fn(), queryOptions: vi.fn(), validate: vi.fn() }));
const rights = reactive({ hidden: new Set<string>(), active: true, allowed: true });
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
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { success: vi.fn() } }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: defineComponent({
  setup: (_, { attrs, slots }) => () => h('panel', attrs, [...slots.default!(), ...slots.footer!({ close: vi.fn() })]),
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
  rights.hidden.clear();
  rights.active = rights.allowed = true;
  api.queryOptions.mockReset().mockResolvedValue({ data: [] });
  api.generate.mockReset().mockResolvedValue({ data: 1 });
  api.prices.mockReset().mockResolvedValue({ data: 1 });
  api.validate.mockReset().mockReturnValue({ rowExtensions: { ext_note: ['A'] } });
});

async function mount(mode: 'generate' | 'price', changes: Partial<Item> = {}, initial: Sku[] = []) {
  const root = node('root');
  const item = reactive({ ...base, ...changes });
  const close = vi.fn();
  const app = renderer.createApp(defineComponent({
    setup: () => () => h(SkuScope, { mode, item, initial, allowed: rights.allowed, onClose: close }),
  }));
  for (const name of ['space', 'button', 'input', 'select', 'alert', 'empty', 'pagination']) app.component('a-' + name, container(name));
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
  return { item, root, close, table, select, confirm, find, codes };
}

describe('款号内按组合生成', () => {
  it('只显示缺失原款。停用行占用，子款不占用，自动和手填混合时其他行不生成', async () => {
    const { root, codes, select, table, confirm, close } = await mount('generate', {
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
    await click(root, '确认生成（2）');
    expect(api.generate).toHaveBeenCalledWith({
      id: base.id, version: 3,
      skuCombinations: [{ itemColorId: red.id, itemSizeId: large.id }, { itemColorId: blue.id, itemSizeId: small.id }],
    }, [{ itemColorId: red.id, itemSizeId: large.id, barcode: '0004' }], { ext_note: ['A'] }, undefined);
    expect(close).toHaveBeenCalledWith(true);
  });
  it('只用可选品牌，跨筛选勾选须复核，品牌关系和品牌档案主键不能混用', async () => {
    api.queryOptions.mockResolvedValue({ data: [{ value: '10', label: 'A' }, { value: '20', label: 'B' }] });
    const { root, find, table, confirm } = await mount('generate', {
      splitBrandFlag: true, colors: [red], sizes: [small],
      brands: [{ id: '50', brandId: '10', primaryFlag: true }, { id: '60', brandId: '20', primaryFlag: false },
        { id: '70', brandId: '30', primaryFlag: false }],
    });
    expect(table().dataSource).toHaveLength(2);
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
    const { root, table, select, codes, find, confirm } = await mount('generate', { colors: [red], sizes });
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
    await click(root, '确认生成（1）');
    expect(api.generate.mock.calls[0][0].skuCombinations).toEqual([{ itemColorId: red.id, itemSizeId: sizes[0].id }]);
    expect(api.generate.mock.calls[0][1]).toBeUndefined();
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
});

function findMessage(root: ReturnType<typeof node>) {
  return all(root).find((entry) => entry.type === 'alert')?.props.message;
}

describe('按所选未审规格更新价格', () => {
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
