import { useDefaultColumnVisibility } from '/@/test-utils/reference-layout';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as runtime from 'vue';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import QuoteBatch from '../quote-batch.vue';
import QuoteTransfer from '../quote-transfer.vue';
import QuotePricing from '../quote-pricing.vue';
import { invalidDecimal, previewAmount, quoteLineOrder, quoteProblem, transferRows } from '../quote-actions';
import { mergeColumn } from '/@/components/support/table-operator/table-column-merge';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
const notices = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn() }));
const denied = runtime.reactive(new Set<string>());
const account = runtime.reactive({ loginStamp: 'A', permissionVersion: 1 });
const user = {
  get loginStamp() { return account.loginStamp; },
  get permissionVersion() { return account.permissionVersion; },
  permissionsReady: true,
  dynamicResources: new Set<string>(),
  hasPermission: (op: string) => !denied.has(op),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key),
};
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({}) }));
vi.mock('ant-design-vue', () => ({ message: notices, theme: { useToken: () => ({ token: runtime.ref({}) }) } }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () =>
          attrs.open ? h('panel', attrs, [...slots.default!(), ...slots.footer!({ close: vi.fn() })]) : null,
    }),
  };
});
vi.mock('/@/components/framework/record-list/record-table.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      inheritAttrs: false,
      setup(_, { attrs, slots, expose }) {
        useDefaultColumnVisibility(attrs);
        expose({ reset: vi.fn() });
        return () => {
          const styles = attrs['table-id'] === 31906;
          const rows = attrs['data-source'] as object[];
          const columns = attrs.columns as object[];
          const cells = styles ? rows.map((record, index) => h('tr', columns.map((column) => h('td', slots.bodyCell?.({ record, column, index }) ?? [])))) : [];
          return h('record-table', attrs, [...(slots.action?.() ?? []), ...cells]);
        };
      },
    }),
  };
});
vi.mock('../../design/inline-fields.vue', () => ({ default: 'inline-fields' }));
vi.mock('../../design/row-cell.vue', () => ({ default: 'row-cell' }));
vi.mock('../../design/row-columns', () => ({
  compareNumber: (left: unknown, right: unknown) => Number(left) - Number(right),
  provideRowSheet: vi.fn(),
  useRowColumns: () => ({ columns: () => [], prepare: vi.fn(), missing: vi.fn() }),
}));
vi.mock('../../design/inline', () => ({
  useInlineFields: () => ({
    ready: { value: true },
    dirty: { value: false },
    visible: { value: [] },
    problem: { value: '' },
    design: { schema: { value: {} }, shown: () => true },
    load: vi.fn(),
    reset: vi.fn(),
    validate: () => true,
    attach: (body: object) => body,
  }),
}));
vi.mock('../field.vue', () => ({ default: 'sample-field' }));
vi.mock('../quote-materials.vue', () => ({ default: 'materials' }));
vi.mock('../quote-variants.vue', () => ({ default: 'variants' }));

const quote = {
  id: '9223372036854775801',
  version: 0,
  status: 'APPROVED',
  amount: '25.12000000',
  styleId: '9223372036854775802',
  color: '蓝',
  size: 'S',
};
const sku = { id: '9223372036854775803', version: 3, priceApprovedFlag: false, itemId: quote.styleId, colorName: '蓝', sizeName: 'S' };
const styles = [
  { id: quote.styleId, version: 2, code: 'KH1' },
  { id: '124', version: 4, code: 'KH2' },
];
const blue = { id: '9213372036854775711', name: '蓝', code: 'BU' };
const red = { id: '9213372036854775712', name: '红', code: 'RD' };
function sourceOptions(url: string) {
  const style = styles.find((item) => url === '/admin/product/item/' + item.id);
  if (style) return { ...style, colors: [blue, red], sizes: [{ name: 'M', code: 'M1' }] };
  if (url.endsWith('/options/color')) return [blue, red].map(({ name }) => ({ id: name, label: name }));
  if (url.endsWith('/options/size')) return [{ id: 'M', label: 'M' }];
}
const cleanup: (() => void)[] = [];
beforeEach(() => {
  account.loginStamp = 'A';
  account.permissionVersion = 1;
  denied.clear();
  user.dynamicResources.clear();
  api.getRequest.mockImplementation(async (url: string) => ({
    data: sourceOptions(url) ?? (url.startsWith('/admin/sample/quote/') ? quote : { list: [url.endsWith('/page') ? { ...sku, outPrice: '0.0000' } : sku], total: 1 }),
  }));
  api.postRequest.mockImplementation(async (path: string) => ({ data: [path.endsWith('/price-transfers') ? sku.id : '1'] }));
});
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));
async function mount(batch: boolean | 'pricing', activeQuote = quote) {
  const pricing = batch === 'pricing';
  const component: Record<string, unknown> = pricing ? QuotePricing : batch ? QuoteBatch : QuoteTransfer;
  if (!component.render && component.ssrRender) {
    const filename = fileURLToPath(new URL(pricing ? '../quote-pricing.vue' : batch ? '../quote-batch.vue' : '../quote-transfer.vue', import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const id = 'quote-action';
    const { bindings } = compileScript(descriptor, { id });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id,
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(runtime);
  }
  const app = renderer.createApp(component, pricing
    ? { quote: { ...quote, status: 'DRAFT' }, disabled: false, view: (key: string) => user.canViewField('sampleQuote', key) }
    : batch ? { targets: styles, disabled: false } : { quote: activeQuote, disabled: false });
  app.provide(runtime.ssrContextKey, { modules: new Set() });
  for (const name of [
    'a-alert',
    'a-button',
    'a-empty',
    'a-checkbox',
    'a-form',
    'a-row',
    'a-form-item',
    'a-input',
    'a-modal',
    'a-pagination',
    'a-popconfirm',
    'a-space',
    'a-spin',
    'a-tab-pane',
    'a-tabs',
    'a-tag',
  ])
    app.component(name, container(name));
  const root = node('root');
  app.mount(root);
  cleanup.push(() => app.unmount());
  await settle();
  const field = (key: string, row = 0) => all(root).filter((el) => el.props.field === key)[row].props;
  const table = (id: number) => all(root).find((el) => el.type === 'record-table' && el.props['table-id'] === id)!.props;
  const switchTo = (index: number) => table(31906)['row-selection'].onSelect(table(31906)['data-source'][index]);
  const props = (name: string) => all(root).find((el) => el.type === name)!.props;
  return { root, field, props, table, switchTo };
}

describe('款号批量报价', () => {
  it('逐行八位小数四舍五入再加计工费、费用和利润，零单价可用，空值与越界不试算', () => {
    expect(
      previewAmount({
        lines: [
          { quantity: '0.5', price: '0.00000001' },
          { quantity: '0.5', price: '0.00000001' },
        ],
      })
    ).toBe('0.00000002');
    expect(previewAmount({ lines: [{ quantity: '2.5', price: '2' }], laborCost: '3', otherCost: '2', profitRate: '15' })).toBe('11.5');
    expect(previewAmount({ lines: [{ quantity: '1', price: '0' }] })).toBe('0');
    expect(previewAmount({ lines: [{ quantity: '0', price: '1' }] })).toBeUndefined();
    expect(previewAmount({ lines: [{ quantity: '1', price: '' }] })).toBeUndefined();
    expect(invalidDecimal('1234567890123456789')).toBe(true);
    expect(invalidDecimal('0.000000001')).toBe(true);
  });
  it('重算工费同时要求操作、工序、计价与工费权限', async () => {
    for (const key of ['sample:quote:applyLabor', 'sampleQuote.price', 'sampleQuote.crafts', 'sampleQuote.laborCost', 'sampleQuote.quantity']) {
      denied.add(key);
      expect(content((await mount('pricing')).root)).not.toContain('按工序重算工费');
      denied.clear();
    }
  });
  it('核对已保存工序的整组金额，确认时仅提交原报价主键和版本', async () => {
    const { root } = await mount('pricing');
    api.getRequest.mockResolvedValueOnce({ data: { ...quote, status: 'DRAFT', laborCost: '9', crafts: [{ quantity: '2.5', price: '4' }] } });
    await click(root, '按工序重算工费');
    expect(content(root)).toContain('原工费 9 元，1 道工序合计 10 元');
    await click(root, '确认覆盖工费');
    expect(api.putRequest).toHaveBeenCalledExactlyOnceWith('/admin/sample/quote/labor-cost', { id: quote.id, version: 0 });
  });
  it('已变更的报价阻止重算，不沿用原草稿版本', async () => {
    const { root } = await mount('pricing');
    api.getRequest.mockResolvedValueOnce({ data: { ...quote, status: 'DRAFT', version: 1 } });
    await click(root, '按工序重算工费');
    expect(notices.warning).toHaveBeenCalledWith('报价已变化，请刷新后重新选择');
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('无批量制单操作权或单价新增权不提供入口', async () => {
    for (const key of ['sample:quote:batchCreate', 'sampleQuoteCreate.price', 'productItem.materials']) {
      denied.add(key);
      expect(content((await mount(true)).root)).not.toContain('批量报价');
      denied.clear();
    }
  });
  it('勾选用料后切款清除选择，移除只影响当前款所选行', async () => {
    const { root, props, table: grid, switchTo } = await mount(true);
    await click(root, '批量报价');
    props('materials').onAppend([{ materialId: '83' }, { materialId: '84' }, { materialId: '85' }]);
    await settle();
    const select = () => {
      const table = grid(31623);
      const rows = table['data-source'];
      table['row-selection'].onChange([table['row-key'](rows[0]), table['row-key'](rows[2])]);
    };
    select();
    await settle();
    switchTo(1);
    await settle();
    expect(grid(31623)['row-selection'].selectedRowKeys).toEqual([]);
    switchTo(0);
    await settle();
    select();
    await settle();
    await click(root, '移除所选（2）');
    expect(grid(31623)['data-source']).toEqual([{ materialId: '84' }]);
  });
  it('款号对照直接填写多款工费和利润率，切换时逐款保留草稿与实时八位小数合计', async () => {
    const { root, props, field, table, switchTo } = await mount(true);
    await click(root, '批量报价');
    expect(content(root)).toContain('KH1');
    expect(content(root)).toContain('KH2');
    expect(content(root)).toContain('待带入用料');
    expect(props('record-table')['table-id']).toBe(31906);
    field('laborCost', 1).onChange('1.00000001');
    await settle();
    expect(props('materials').id).toBe(styles[1].id);
    props('materials').onAppend([{ materialId: '80', quantity: '0.5', price: '0.00000001' }]);
    await settle();
    field('profitRate').onChange('15');
    await settle();
    props('materials').onAppend([{ materialId: '81', quantity: '2.5', price: '2' }]);
    await settle();
    expect(content(root)).toContain('1.00000002');
    expect(content(root)).toContain('5.75');
    expect(content(root)).toContain('已填写');
    expect(table(31906)['data-source'].map((e: { quote: object }) => e.quote)).toMatchObject([
      { profitRate: '15', lines: [{ materialId: '81' }] },
      { laborCost: '1.00000001', lines: [{ materialId: '80' }] },
    ]);
    switchTo(1);
    await settle();
    expect(table(31623)['data-source'][0].materialId).toBe('80');
    expect(content(root)).toContain('预计报价 1.00000002 元');
  });
  it('单张报价默认顺序保留其余字段，个人显隐、顺序及列宽仍按原键覆盖', () => {
    const source = ['materialId', 'spec', 'quantity', 'lossRate', 'price'];
    const fields = quoteLineOrder(source);
    expect(fields).toEqual(['materialId', 'quantity', 'price', 'spec', 'lossRate']);
    expect(source).toEqual(['materialId', 'spec', 'quantity', 'lossRate', 'price']);
    expect(quoteLineOrder(['materialId', 'spec', 'quantity'])).toEqual(['materialId', 'quantity', 'spec']);
    const saved = ['lossRate', 'lineRemark', 'spec'].map((columnKey, i) => ({ columnKey, sort: i + 1, width: 171 + i, showFlag: columnKey !== 'lineRemark' }));
    const options = [...fields.slice(3), 'lineRemark'].map((dataIndex) => ({ dataIndex, title: dataIndex }));
    const columns = mergeColumn(options, saved).newColumns;
    expect(columns.filter((c) => c.showFlag).map((c) => c.dataIndex)).toEqual(['lossRate', 'spec']);
    expect(columns[2].width).toBe(173);
  });
  it('窄面板优先展示款色、尺码、数量及单价，缺单价时仅提示需补的单元格', async () => {
    const { root, props, table } = await mount(true);
    await click(root, '批量报价');
    const keys = (id: number) => table(id).columns.map((column: { dataIndex: string }) => column.dataIndex);
    expect(keys(31906).slice(0, 3)).toEqual(['code', 'color', 'size']);
    expect(keys(31623).slice(0, 3)).toEqual(['materialId', 'quantity', 'price']);
    props('materials').onAppend([{ materialId: '80', quantity: '1.20' }]);
    await settle();
    expect(content(root)).toContain('请填写第 1 行单价');
    expect(content(root)).not.toContain('数量须大于零');
  });
  it('报价金额和选填项按权限裁剪，不创建相应的筛选列', async () => {
    denied.add('sampleQuote.amount');
    denied.add('sampleQuoteCreate.laborCost');
    const { root, props, table } = await mount(true);
    await click(root, '批量报价');
    props('materials').onAppend([{ materialId: '80', quantity: '10', price: '1.21' }]);
    await settle();
    expect(table(31906).columns.some((c: { dataIndex: string }) => ['amount', 'laborCost'].includes(c.dataIndex))).toBe(false);
    expect(content(root)).not.toContain('预计报价');
    expect(content(root)).not.toContain('12.1');
  });
  it('明细查排剔除隐藏勾选，恢复后不能删到此前被筛掉的行', async () => {
    const { root, props, table } = await mount(true);
    await click(root, '批量报价');
    props('materials').onAppend([{ materialId: '83' }, { materialId: '84' }, { materialId: '85' }]);
    await settle();
    const lines = table(31623);
    const rows = lines['data-source'];
    const ids = rows.map(lines['row-key']);
    lines['row-selection'].onChange(ids);
    lines.onLocalRows([rows[2]]);
    await settle();
    expect(table(31623)['row-selection'].selectedRowKeys).toEqual([ids[2]]);
    table(31623)['row-selection'].onChange(ids);
    await settle();
    await click(root, '移除所选（1）');
    expect(table(31623)['data-source']).toEqual([{ materialId: '83' }, { materialId: '84' }]);
  });
  it('筛掉当前款号后不能操作隐藏用料，提交仍检查完整原始批次', async () => {
    const { root, props, field, table, switchTo } = await mount(true);
    await click(root, '批量报价');
    field('customerId').onChange('853', '客户');
    props('materials').onAppend([{ materialId: '80', quantity: '1', price: '0' }]);
    await settle();
    const entries = table(31906)['data-source'];
    table(31906).onLocalRows([entries[1]]);
    await settle();
    expect(content(root)).toContain('当前款号已被筛选隐藏');
    switchTo(1);
    await settle();
    expect(props('materials').id).toBe(styles[1].id);
    props('materials').onAppend([{ materialId: '81', quantity: '2', price: '1' }]);
    await settle();
    await click(root, '生成 2 张报价草稿');
    expect(api.postRequest.mock.calls[0][1].entries.map((e: { quote: { styleId: string } }) => e.quote.styleId))
      .toEqual(styles.map((s) => s.id));
  });
  it('同款追加色码用独立行键，旧行费用、用料和动态字段不丢失，迟到的带入不能串行', async () => {
    const { root, field, props, table, switchTo } = await mount(true);
    await click(root, '批量报价');
    await field('color').onChange('蓝');
    field('laborCost').onChange('1.250');
    const line = { materialId: '45', price: '2', quantity: '3', rowExtensions: { old: ['本行'] } };
    const previous = props('materials').onAppend;
    previous([line]);
    await settle();
    await click(root, '追加色码报价');
    const picker = props('variants');
    expect(picker.empty).toBe(false);
    expect(picker.remaining).toBe(18);
    picker.onApply([{ color: '红', size: 'M' }], false);
    await settle();
    const entries = table(31906)['data-source'];
    expect(entries).toHaveLength(3);
    expect(new Set(entries.map(table(31906)['row-key'])).size).toBe(3);
    expect(entries[0].quote).toMatchObject({ color: '蓝', laborCost: '1.250', lines: [line] });
    expect(entries[1].quote).toEqual({ styleId: quote.styleId, color: '红', size: 'M', lines: [] });
    expect(props('materials')['color-name']).toBe('红');
    previous([line]);
    expect(table(31623)['data-source']).toHaveLength(0);
    props('materials').onAppend([{ materialId: '88', price: '5', quantity: '3' }]);
    await settle();
    const confirm = props('a-popconfirm').onConfirm;
    switchTo(0);
    await settle();
    confirm();
    expect(entries).toHaveLength(3);
    expect(table(31623)['data-source']).toEqual([line]);
    switchTo(1);
    await settle();
    props('a-popconfirm').onConfirm();
    await settle();
    expect(entries).toHaveLength(2);
    expect(entries[0].quote.lines).toEqual([line]);
  });
  it('取消后旧请求迟到不覆盖新款，旧弹窗的回调也不能向新款追加同名色码', async () => {
    const { root, field, props, switchTo, table } = await mount(true);
    await click(root, '批量报价');
    let fail!: (reason: Error) => void;
    api.getRequest.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    const pending = all(root).find((e) => content(e).trim() === '追加色码报价' && e.props.onClick)!.props.onClick();
    await settle();
    const first = props('variants');
    expect(first.options).toBeUndefined();
    first.onCancel();
    switchTo(1);
    await settle();
    await click(root, '追加色码报价');
    fail(new Error('迟到的请求'));
    await pending;
    await settle();
    expect(notices.warning).not.toHaveBeenCalled();
    expect(props('variants').code).toBe('KH2');
    first.onApply([{ color: '蓝' }], false);
    expect(table(31906)['data-source']).toHaveLength(2);
    props('variants').onCancel();
    await settle();
    const stale = props('materials').onAppend;
    await field('size', 1).onChange('M');
    await settle();
    stale([{ materialId: '45', quantity: '1', price: '1' }]);
    expect(table(31623)['data-source']).toHaveLength(0);
  });
  it('首组填入空白行，可混用单色、单码以及色码组合，同款统一复核并提交三张独立草稿', async () => {
    const { root, field, props, table, switchTo } = await mount(true);
    await click(root, '批量报价');
    field('customerId').onChange('853', '客户');
    switchTo(1);
    await settle();
    props('a-popconfirm').onConfirm();
    await settle();
    await click(root, '追加色码报价');
    expect(props('variants').empty).toBe(true);
    props('variants').onApply([{ color: '蓝' }, { size: 'M' }, { color: '蓝', size: 'M' }], true);
    await settle();
    expect(table(31906)['data-source']).toHaveLength(3);
    for (let i = 0; i < 3; i++) {
      switchTo(i);
      await settle();
      props('materials').onAppend([{ materialId: '8' + i, quantity: '1', price: '2' }]);
    }
    await settle();
    api.getRequest.mockClear();
    const submit = props('panel')['save-changes'];
    api.postRequest.mockResolvedValueOnce({ data: ['9007199254740996', '9007199254740998', '9007199254741000'] });
    await click(root, '生成 3 张报价草稿');
    expect(props('panel').open).toBe(true);
    expect(props('panel').dirty).toBe(false);
    expect(props('panel')['save-changes']).toBeUndefined();
    expect(table(31906)['data-source']).toHaveLength(3);
    await submit();
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.getRequest.mock.calls.filter(([url]) => url.startsWith('/admin/product/item/'))).toHaveLength(1);
    const entries = api.postRequest.mock.calls[0][1].entries;
    expect(entries).toHaveLength(3);
    expect(entries.map(({ quote }: { quote: object }) => quote)).toMatchObject([
      { color: '蓝', lines: [{ materialId: '80' }] },
      { size: 'M', lines: [{ materialId: '81' }] },
      { color: '蓝', size: 'M', lines: [{ materialId: '82' }] },
    ]);
    for (const entry of entries) {
      expect(entry).toMatchObject({ styleVersion: 2, quote: { styleId: quote.styleId, customerId: '853' } });
      expect(entry).not.toHaveProperty('key');
      expect(entry.quote).not.toHaveProperty('key');
    }
  });
  it('输入和制单两次拒绝名称相同而主键不同的款色，读失败可重试，不误报已提交', async () => {
    const { root, field, props, table, switchTo } = await mount(true);
    await click(root, '批量报价');
    field('customerId').onChange('853', '客户');
    const repeated = { ...styles[0], colors: [blue, { ...red, name: '蓝' }] };
    api.getRequest.mockResolvedValueOnce({ data: repeated });
    await field('color').onChange('蓝');
    expect(table(31906)['data-source'][0].quote.color).toBeUndefined();
    expect(notices.warning).toHaveBeenCalledWith(expect.stringContaining('重复或不可用'));
    await field('color').onChange('蓝');
    props('materials').onAppend([{ materialId: '80', quantity: '1', price: '2' }]);
    switchTo(1);
    await settle();
    props('materials').onAppend([{ materialId: '81', quantity: '2', price: '2' }]);
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: repeated });
    await click(root, '生成 2 张报价草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(props('materials').id).toBe(styles[0].id);
    api.getRequest.mockRejectedValueOnce(new Error('离线'));
    await click(root, '生成 2 张报价草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(content(root)).not.toContain('提交结果未确认');
    await click(root, '生成 2 张报价草稿');
    expect(api.postRequest).toHaveBeenCalledOnce();
  });
  it('禁写色码不请求对应候选，手动改成与隐藏行重复时拒绝整批提交', async () => {
    denied.add('sampleQuoteCreate.size');
    const { root, field, props, table } = await mount(true);
    await click(root, '批量报价');
    field('customerId').onChange('853', '客户');
    await click(root, '追加色码报价');
    expect(api.getRequest.mock.calls.some(([url]) => url.endsWith('/options/size'))).toBe(false);
    props('variants').onApply([{ size: 'M' }], true);
    await settle();
    expect(table(31906)['data-source']).toHaveLength(2);
    props('variants').onApply([{ color: '蓝' }, { color: '红' }], true);
    await settle();
    props('materials').onAppend([{ materialId: '80', quantity: '1', price: '2' }]);
    await field('color', 1).onChange('蓝');
    await settle();
    table(31906).onLocalRows([table(31906)['data-source'][0]]);
    await settle();
    await click(root, '生成 3 张报价草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(notices.warning).toHaveBeenCalledWith(expect.stringContaining('与第 1 行重复'));
  });
  it('两款分别选色、带入用料，避免提交只读字段和展示文本，缺少用料不部分制单', async () => {
    denied.add('sampleQuoteCreate.spec');
    const { root, field, props } = await mount(true);
    await click(root, '批量报价');
    field('date').onChange('2026-12-28');
    field('customerId').onChange('853', '客户');
    await field('color').onChange('蓝');
    props('materials').onAppend([{ materialId: '839', materialName: '棉布', quantity: '0.75', price: '16', spec: '禁止提交' }]);
    await settle();
    await click(root, '生成 2 张报价草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(props('materials').id).toBe(styles[1].id);
    await field('size', 1).onChange('M');
    props('materials').onAppend([{ materialId: '821', quantity: '1', price: '0' }]);
    await settle();
    await click(root, '生成 2 张报价草稿');
    expect(api.postRequest).toHaveBeenCalledExactlyOnceWith('/admin/sample/quote/batches', {
      entries: [
        {
          styleVersion: 2,
          quote: {
            date: '2026-12-28',
            styleId: styles[0].id,
            customerId: '853',
            color: '蓝',
            lines: [{ materialId: '839', quantity: '0.75', price: '16' }],
          },
        },
        {
          styleVersion: 4,
          quote: {
            date: '2026-12-28',
            styleId: styles[1].id,
            customerId: '853',
            size: 'M',
            lines: [{ materialId: '821', quantity: '1', price: '0' }],
          },
        },
      ],
    });
  });
});

describe('报价回写规格出货价', () => {
  it('报价仅允许已审核、可见且不超出目标精度的来源', () => {
    for (const amount of ['0', '10.12340000', '99999999999999.9999']) expect(quoteProblem({ ...quote, amount })).toBe('');
    for (const amount of ['-2', '10.12345', '100000000000000', '', undefined]) expect(quoteProblem({ ...quote, amount })).not.toBe('');
    expect(transferRows({ ...quote, status: 'DRAFT' }, [sku], true)).toEqual([]);
  });
  it('同批存在错款、错色、错码、已审、缺版本、同价、重复或超量规格时整批拒绝', () => {
    for (const patch of [
      { itemId: '1' },
      { colorName: '白' },
      { sizeName: 'L' },
      { priceApprovedFlag: true },
      { version: undefined },
      { outPrice: '25.12' },
    ]) {
      expect(transferRows(quote, [sku, { ...sku, id: '124', ...patch }], true)).toEqual([]);
    }
    expect(transferRows(quote, [sku, sku], true)).toEqual([]);
    expect(
      transferRows(
        quote,
        Array.from({ length: 101 }, (_, i) => ({ ...sku, id: String(i + 1) })),
        true
      )
    ).toEqual([]);
  });
  it('没有回写权或出货价查看权不提供入口', async () => {
    for (const key of ['sample:quote:transferPrice', 'productPrice.outPrice', 'sampleQuote.amount', 'sampleQuote.color', 'sampleQuote.size']) {
      denied.add(key);
      expect(content((await mount(false)).root)).not.toContain('回写规格价');
      denied.clear();
    }
  });
  it('回写前先检查原单权限和版本，失败时不能将不可见字段当作不限色码', async () => {
    const { root } = await mount(false);
    api.getRequest.mockClear();
    api.getRequest.mockRejectedValueOnce(new Error('无来源查看权'));
    await click(root, '回写规格价');
    expect(api.getRequest).toHaveBeenCalledExactlyOnceWith('/admin/sample/quote/' + quote.id, { forPriceTransfer: true });
    expect(content(root)).not.toContain('不限颜色');
    api.getRequest.mockResolvedValueOnce({ data: { ...quote, version: 1 } });
    await click(root, '回写规格价');
    expect(api.getRequest).toHaveBeenCalledTimes(2);
    expect(content(root)).not.toContain('勾选本页可用规格');
  });
  it('报价查排作用于完整候选和已定价规格，换页保留，重置及切换页签清除旧条件', async () => {
    const { root, props } = await mount(false);
    await click(root, '回写规格价');
    const table = props('record-table');
    const headerFilters = [{ field: 'sizeName', value: 'S' }];
    const headerSort = { field: 'colorName', asc: false };
    Object.assign(table.query, { headerFilters, headerSort });
    await table.onQueryChange();
    expect(api.getRequest).toHaveBeenLastCalledWith(
      '/admin/product/price/candidates',
      expect.objectContaining({
        itemId: quote.styleId,
        colorName: '蓝',
        sizeName: 'S',
        headerFilters,
        headerSort,
        pageNum: 1,
      })
    );
    const pagination = props('a-pagination');
    await pagination.onChange(2, pagination['page-size']);
    expect(api.getRequest).toHaveBeenLastCalledWith(
      '/admin/product/price/candidates',
      expect.objectContaining({ headerFilters, headerSort, pageNum: 2 })
    );
    props('a-tabs').onChange('existing');
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price/page', expect.objectContaining({ itemId: quote.styleId, pageNum: 1 }));
    expect(props('record-table').query).toEqual({});
    props('record-table').query.headerSort = { field: 'outPrice', asc: true };
    await props('record-table').onQueryChange();
    expect(api.getRequest).toHaveBeenLastCalledWith(
      '/admin/product/price/page',
      expect.objectContaining({ headerSort: { field: 'outPrice', asc: true } })
    );
    await click(root, '重置');
    expect(props('record-table').query).toEqual({});
  });

  it('回写规格价从真实标准色码键读取，排除跨款和无权品牌，核对页保留提示且不写入转价请求', async () => {
    user.dynamicResources = new Set(['productColor', 'productSize', 'productBrand']);
    denied.add('productPrice.itemBrandId');
    const row = { ...sku, itemColorId: '11', itemSizeId: '12', colorId: '21', sizeId: '22', brandId: '23' };
    api.getRequest.mockImplementation(async (path: string, query: { ids?: string }) => {
      if (path.startsWith('/admin/sample/quote/')) return { data: quote };
      if (path.endsWith('/references')) return { data: {
        columns: [{ code: 'ext_group', label: '系列' }],
        rows: (query.ids?.split(',') ?? []).map((id) => ({ id, values: { ext_group: '系列' + id } })),
      } };
      return { data: { list: [row, { ...row, itemId: '99', colorId: '98', sizeId: '97' }], total: 2 } };
    });
    const { root, props } = await mount(false);
    await click(root, '回写规格价');
    await settle();
    const cells = () => {
      const table = props('record-table');
      return (table.columns as { companyDisplay?: (value: object) => string }[])
        .flatMap((column) => column.companyDisplay ? [column.companyDisplay(table['data-source'][0])] : []);
    };
    expect(cells()).toEqual(['系列21', '系列22']);
    expect(api.getRequest).toHaveBeenCalledWith('/admin/pageFields/productColor/references', { view: 'list', ids: '21' });
    expect(api.getRequest).toHaveBeenCalledWith('/admin/pageFields/productSize/references', { view: 'list', ids: '22' });
    expect(api.getRequest.mock.calls.some(([path]) => path === '/admin/pageFields/productBrand/references')).toBe(false);
    await click(root, '勾选本页可用规格');
    await click(root, '核对 1 个规格');
    await settle();
    expect(cells()).toEqual(['系列21', '系列22']);
    const submit = all(root).find((el) => el.type === 'a-button' && content(el).includes('确认回写'))!.props.onClick;
    await submit();
    expect(api.postRequest).toHaveBeenCalledExactlyOnceWith('/admin/sample/quote/price-transfers', {
      entries: [{ quoteId: quote.id, quoteVersion: 0, skuId: sku.id, skuVersion: 3, replace: false }],
    });
  });

  it('新增权限只能进入候选，保留字符串主键，提交中连点仅写一次', async () => {
    denied.add('product:price:update');
    const { root } = await mount(false);
    await click(root, '回写规格价');
    expect(api.getRequest).toHaveBeenCalledWith(
      '/admin/product/price/candidates',
      expect.objectContaining({ itemId: quote.styleId, colorName: '蓝', sizeName: 'S' })
    );
    await click(root, '勾选本页可用规格');
    await click(root, '核对 1 个规格');
    const submit = all(root).find((el) => el.type === 'a-button' && content(el).includes('确认回写'))!.props.onClick;
    await Promise.all([submit(), submit()]);
    expect(api.postRequest).toHaveBeenCalledExactlyOnceWith('/admin/sample/quote/price-transfers', {
      entries: [{ quoteId: quote.id, quoteVersion: 0, skuId: sku.id, skuVersion: 3, replace: false }],
    });
  });
  it('首次来源查询经过 A→B→A 后不再加载旧规格，来源同号同版而换款、换色或改价也拒绝', async () => {
    const active = runtime.reactive({ ...quote });
    const { root } = await mount(false, active);
    let finish!: (result: object) => void;
    api.getRequest.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const old = all(root).find((el) => el.type === 'a-button' && content(el).includes('回写规格价'))!.props.onClick();
    active.id = '77';
    active.id = quote.id;
    finish({ data: quote });
    await old;
    for (const change of [{ styleId: '77' }, { color: '红' }, { amount: '25.13' }, { status: 'DRAFT' }]) {
      api.getRequest.mockResolvedValueOnce({ data: { ...quote, ...change } });
      await click(root, '回写规格价');
    }
    expect(content(root)).not.toContain('勾选本页可用规格');
    expect(api.getRequest.mock.calls.some(([path]) => path.startsWith('/admin/product/price/'))).toBe(false);
  });
  it('切回原报价后仅保留新页，迟到的规格候选不能回填或参与勾选', async () => {
    const active = runtime.reactive({ ...quote });
    const { root, props } = await mount(false, active);
    let finish!: (result: object) => void;
    api.getRequest.mockResolvedValueOnce({ data: quote }).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    await click(root, '回写规格价');
    active.id = '77';
    active.id = quote.id;
    await settle();
    await click(root, '回写规格价');
    finish({ data: { list: [{ ...sku, id: '19' }], total: 1 } });
    await settle();
    expect(props('record-table')['data-source'].map((row: typeof sku) => row.id)).toEqual([sku.id]);
    await click(root, '勾选本页可用规格');
    await click(root, '核对 1 个规格');
    expect(props('record-table')['data-source'][0].id).toBe(sku.id);
  });
  it('未定价页拒绝错款、伪主键、缺版本和已定价记录，已选规格换版须重新勾选', async () => {
    const { root, props } = await mount(false);
    const list = [sku, { ...sku, id: '9', itemId: '10' }, { ...sku, id: 11 }, { ...sku, id: '12', version: -1 },
      { ...sku, id: '13', outPrice: '0' }, { ...sku, id: '14', tagPrice: '3.1' }];
    api.getRequest.mockResolvedValueOnce({ data: quote }).mockResolvedValueOnce({ data: { list, total: list.length } });
    await click(root, '回写规格价');
    expect(props('record-table')['data-source'].map((row: typeof sku) => row.id)).toEqual([sku.id]);
    await click(root, '勾选本页可用规格');
    expect(content(root)).toContain('核对 1 个规格');
    api.getRequest.mockResolvedValueOnce({ data: { list: [{ ...sku, version: 4 }], total: 1 } });
    await props('record-table').onQueryChange();
    await settle();
    expect(content(root)).toContain('核对 0 个规格');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('换账号、权限换版、单项改价权或单款类撤回重授均作废原勾选、确认与提交回调', async () => {
    const active = runtime.reactive({ ...quote });
    const { root, props } = await mount(false, active);
    const preview = async () => {
      await click(root, '回写规格价');
      props('a-tabs').onChange('existing');
      await settle();
      await click(root, '勾选本页可用规格');
      await click(root, '核对 1 个规格');
    };
    const submit = () => all(root).find((el) => el.type === 'a-button' && content(el).includes('确认回写'))!.props;
    await preview();
    for (const changed of [
      () => { active.version++; active.version--; },
      () => { active.styleId = '17'; active.styleId = quote.styleId; },
      () => { account.loginStamp = 'B'; account.loginStamp = 'A'; },
      () => { account.permissionVersion++; },
      () => { denied.add('product:price:update'); denied.delete('product:price:update'); },
      () => { denied.add('product:item:queryFormalItem'); denied.delete('product:item:queryFormalItem'); },
    ]) {
      const confirm = props('a-checkbox').onChange;
      confirm({ target: { checked: true } });
      await settle();
      expect(submit().disabled).toBe(false);
      const send = submit().onClick;
      changed();
      await settle();
      expect(content(root)).not.toContain('确认回写');
      await preview();
      confirm({ target: { checked: true } });
      await settle();
      expect(submit().disabled).toBe(true);
      props('a-checkbox').onChange({ target: { checked: true } });
      await settle();
      await send();
      expect(api.postRequest).not.toHaveBeenCalled();
    }
    await submit().onClick();
    expect(api.postRequest).toHaveBeenCalledExactlyOnceWith('/admin/sample/quote/price-transfers', {
      entries: [{ quoteId: quote.id, quoteVersion: 0, skuId: sku.id, skuVersion: 3, replace: true }],
    });
    expect(notices.success).toHaveBeenCalledTimes(1);
  });
  it('已定价但无原出货价仍需修改权，错规格回执阻断重复提交', async () => {
    const { root, props } = await mount(false);
    const preview = async () => {
      await click(root, '回写规格价');
      api.getRequest.mockResolvedValueOnce({ data: { list: [{ ...sku, outPrice: null, tagPrice: '1' }], total: 1 } });
      props('a-tabs').onChange('existing');
      await settle();
      await click(root, '勾选本页可用规格');
      await click(root, '核对 1 个规格');
    };
    const submit = () => all(root).find((el) => el.type === 'a-button' && content(el).includes('确认回写'))!.props;
    await preview();
    const previous = submit().onClick;
    denied.add('product:price:update');
    await previous();
    expect(api.postRequest).not.toHaveBeenCalled();
    denied.clear();
    await settle();
    await preview();
    api.postRequest.mockResolvedValueOnce({ data: ['52'] });
    await submit().onClick();
    await settle();
    expect(props('a-alert').message).toContain('回写结果与勾选规格不一致');
    await submit().onClick();
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(notices.success).not.toHaveBeenCalled();
  });
  it('提交后的旧回执经过 A→B→A 不显示本次已成功，也不会为切回的报价重发', async () => {
    const active = runtime.reactive({ ...quote });
    const { root } = await mount(false, active);
    await click(root, '回写规格价');
    await click(root, '勾选本页可用规格');
    await click(root, '核对 1 个规格');
    let finish!: (result: object) => void;
    api.postRequest.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const send = all(root).find((el) => el.type === 'a-button' && content(el).includes('确认回写'))!.props.onClick;
    const pending = send();
    active.id = '88';
    active.id = quote.id;
    finish({ data: [sku.id] });
    await pending;
    await settle();
    await send();
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(notices.success).not.toHaveBeenCalled();
    expect(content(root)).not.toContain('确认回写');
    await click(root, '回写规格价');
    expect(content(root)).toContain('核对 0 个规格');
  });
  it('已有零价仍须确认覆盖，取消勾选后确认作废', async () => {
    denied.add('product:price:add');
    const { root, props } = await mount(false);
    await click(root, '回写规格价');
    expect(api.getRequest).toHaveBeenCalledWith('/admin/product/price/page', expect.objectContaining({ itemId: quote.styleId }));
    await click(root, '勾选本页可用规格');
    await click(root, '核对 1 个规格');
    const submit = all(root).find((el) => el.type === 'a-button' && content(el).includes('确认回写'))!.props;
    expect(submit.disabled).toBe(true);
    await submit.onClick();
    expect(api.postRequest).not.toHaveBeenCalled();
    props('a-checkbox').onChange({ target: { checked: true } });
    await settle();
    await click(root, '取消全部勾选');
    expect(submit.disabled).toBe(true);
    expect(transferRows(quote, [{ ...sku, outPrice: '0' }], true)[0].replace).toBe(true);
  });
});
