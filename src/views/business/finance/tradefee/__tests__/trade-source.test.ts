import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { batchIssue } from '/@/views/business/finance/tradefee/components/source-selection';
import type { FeeSource } from '/@/api/business/finance/tradefee/tradefee-model';
import SourcePicker from '/@/views/business/finance/tradefee/components/source-picker.vue';
import TradeForm from '/@/views/business/finance/tradefee/form.vue';

const api = vi.hoisted(() => ({
  sources: vi.fn(),
  page: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  save: vi.fn(),
  detail: vi.fn(),
  error: vi.fn(),
}));
const auth = reactive({ current: true, denied: new Set<string>() });
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => auth.current }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('/@/api/business/finance/tradefee/tradefee-api', () => ({ tradeFeeApi: api }));
vi.mock('/@/api/business/quality/workshop/workshop-api', () => ({ workshopApi: api }));
vi.mock('/@/api/business/finance/finance-model', () => ({ evidenceIssue: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (name: string) => !auth.denied.has(name),
    canViewField: (resource: string, key: string) => !auth.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !auth.denied.has(resource + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { warning: api.warning, success: api.success },
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    load: vi.fn(),
    ready: ref(true),
    dirty: ref(false),
    problem: ref(null),
    design: { values: ref({}), schema: ref({}) },
    validate: () => true,
    attach: (value: object) => value,
  }),
}));
vi.mock('/@/components/business/design/value-rule', () => ({ mainViolation: vi.fn() }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: container('panel') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('fields') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('common') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
vi.mock('/@/components/support/file-preview/index.vue', () => ({ default: container('preview') }));

const invoice = '出口发票';
const incoming = '进口费用';
const sample = (suffix: string, extra: Partial<FeeSource> = {}): FeeSource => ({
  sourceId: '9223372036854775792',
  sourceLineId: '900719925474099' + suffix,
  sourceVersion: 0,
  sourceNumber: '出库#' + suffix,
  goods: '货品' + suffix,
  price: '100.000000',
  quantity: '0.100001',
  unit: '件',
  ...extra,
});
const lot = (id: string): FeeSource => ({
  sourceId: id,
  sourceVersion: 3,
  goods: '示例' + id,
  sourceNumber: '入库' + id,
  quantity: '45',
});
const sources = [sample('1'), sample('2', { price: '100' }), sample('3')];
let unmount: () => void;
beforeEach(() => {
  auth.current = true;
  auth.denied.clear();
  vi.resetAllMocks();
  api.sources.mockResolvedValue(sources);
  api.page.mockResolvedValue({ data: { list: [{ id: '9', number: '检验9', inspectionQty: '9', version: 1 }], total: 56 } });
});
afterEach(() => unmount?.());

async function mount(opts: { form?: boolean; id?: string; kind?: string; single?: boolean; existing?: FeeSource[]; settings?: boolean } = {}) {
  const choose = vi.fn(),
    cancel = vi.fn();
  const root = node('root');
  const props = {
    kind: opts.kind ?? invoice,
    showUnit: true,
    existing: opts.single ? undefined : opts.existing ?? [],
    onChoose: choose,
    onCancel: cancel,
  };
  const app = opts.form ? renderer.createApp(TradeForm) : renderer.createApp(SourcePicker, props);
  if (opts.settings) app.config.globalProperties.$privilege = () => true;
  for (const name of [
    'space',
    'row',
    'col',
    'form',
    'form-item',
    'input',
    'input-group',
    'input-number',
    'textarea',
    'select',
    'select-option',
    'radio-group',
    'radio-button',
    'tag',
    'button',
    'pagination',
    'alert',
  ])
    app.component('a-' + name, container(name));
  app.component(
    'a-modal',
    defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () =>
          attrs.open ? h('modal', attrs, [...(slots.default?.() ?? []), ...(slots.footer?.() ?? [])]) : null,
    })
  );
  app.component(
    'a-table',
    defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () => {
          const cols = attrs.columns as { dataIndex: string }[];
          return h('table', attrs, [
            ...cols.flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...(attrs.dataSource as Record<string, unknown>[]).map((record) =>
              h('tr', cols.map((column) => h('td', slots.bodyCell?.({ column, record, text: record[column.dataIndex] }) ?? [])))
            ),
          ]);
        },
    })
  );
  const vm = app.mount(root) as unknown as { showModal(id?: string): Promise<void> };
  unmount = () => app.unmount();
  if (opts.form) await vm.showModal(opts.id);
  await settle();
  const nodes = (type: string) => all(root).filter((n) => n.type === type);
  const last = (type: string) => nodes(type).at(-1)!.props;
  const table = () => last('table');
  const rows = () => table().dataSource as FeeSource[];
  const selection = () => table()['row-selection'] ?? table().rowSelection;
  const pick = async (...indices: number[]) => {
    const key = table()['row-key'] ?? table().rowKey;
    selection().onChange(indices.map((i) => key(rows()[i])));
    await settle();
  };
  const header = (field: string) =>
    nodes('header')
      .filter((n) => n.props.field === field)
      .at(-1)!.props;
  const search = async (value: string) => {
    nodes('input')
      .find((n) => n.props['aria-label'] === '查找来源')!
      .props['onUpdate:value'](value);
    last('form').onSubmit({ preventDefault() {} });
    await settle();
  };
  const mode = async () => {
    last('radio-group').onChange();
    await settle();
  };
  const draft = () => last('panel').draft;
  return { root, nodes, last, table, rows, selection, header, mode, draft, search, pick, choose, cancel };
}

describe('合票和费用批次选择', () => {
  it('不同查询的已选来源须先完整核对，按勾选顺序返回原始长主键', async () => {
    const { root, pick, rows, search, choose } = await mount();
    await pick(1);
    api.sources.mockResolvedValue([sources[0]]);
    await search(' 出库#1 ');
    expect(api.sources).toHaveBeenLastCalledWith(invoice, '出库#1');
    await pick(0);
    await click(root, '核对全部已选（2）');
    expect(choose).not.toHaveBeenCalled();
    expect(rows()).toEqual([sources[1], sources[0]]);
    await click(root, '带入已选（2）');
    expect(choose).toHaveBeenCalledWith([sources[1], sources[0]]);
    await click(root, '带入已选（2）');
    expect(choose).toHaveBeenCalledTimes(1);
  });
  it('同单同价可连续点击单号，不关窗，已选清单支持取消错选和清空', async () => {
    const { root, rows, pick, selection, choose } = await mount();
    await click(root, '出库#3');
    await click(root, '出库#1');
    expect(choose).not.toHaveBeenCalled();
    await click(root, '查看已选（2）');
    expect(rows()).toEqual([sources[2], sources[0]]);
    await pick(1);
    expect(selection().selectedRowKeys).toEqual([sources[0].sourceLineId]);
    await click(root, '清空本次选择');
    expect(rows()).toEqual(sources);
    expect(selection().selectedRowKeys).toEqual([]);
  });
  it('全选遇到同单混价整批拒绝，已选基准后禁用不匹配行', async () => {
    api.sources.mockResolvedValue([sources[0], sample('4', { price: '100.000001' }), sample('5', { sourceId: '2' }), sample('6', { unit: '米' })]);
    const { rows, selection, pick } = await mount();
    await pick(0, 1, 2, 3);
    expect(selection().selectedRowKeys).toEqual([]);
    expect(api.warning).toHaveBeenCalled();
    await pick(0);
    expect(rows().map((row) => selection().getCheckboxProps(row).disabled)).toEqual([false, true, true, true]);
    await pick(0, 2);
    expect(selection().selectedRowKeys).toEqual([sources[0].sourceLineId]);
  });
  it('已入草稿的行、来源版本不符、缺单位、非正数和越界行禁止带入', async () => {
    const existing = [sources[0]];
    const { rows, selection, pick } = await mount({ existing });
    expect(selection().getCheckboxProps(rows()[0]).disabled).toBe(true);
    for (const delta of [{ unit: undefined }, { sourceVersion: 1 }, { quantity: '0.000' }, { price: '0' }, { sourceLineId: undefined }]) {
      expect(batchIssue([...existing, sample('2', delta)], true)).toBeTruthy();
    }
    expect(batchIssue([sample('1', { quantity: '99999999999999' }), sample('2', { quantity: '1' })], true)).toContain('数量超出');
    expect(batchIssue([sample('1', { price: '1.0E+2' }), sources[1]], true)).toBe('');
    await pick(1);
    expect(selection().selectedRowKeys).toEqual([sources[1].sourceLineId]);
    expect(existing).toHaveLength(1);
  });
  it('50 行上限包含已入草稿，超限不能部分接受', async () => {
    const existing = Array.from({ length: 49 }, (_, i) => lot('a' + i));
    api.sources.mockResolvedValue([lot('98'), lot('99')]);
    const { root, pick, selection, choose } = await mount({ kind: incoming, existing });
    await pick(0, 1);
    expect(selection().selectedRowKeys).toEqual([]);
    await pick(1);
    await click(root, '带入已选（1）');
    expect(choose).toHaveBeenCalledWith([lot('99')]);
    expect(existing.length).toBe(49);
  });
  it('表头筛选不会把隐藏行静默带入，也可直接取消未写入的选择', async () => {
    const { root, pick, rows, header, choose, cancel } = await mount();
    await pick(0, 1);
    header('goods').onFilter('货品1');
    await settle();
    expect(rows()).toHaveLength(1);
    await click(root, '核对全部已选（2）');
    expect(rows()).toHaveLength(2);
    await click(root, '取消');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(choose).not.toHaveBeenCalled();
  });
  it('刷新版本变化取消过期选择，晚到的旧查询不会覆盖当前结果', async () => {
    const { root, rows, pick, selection, search } = await mount();
    await pick(0);
    api.sources.mockResolvedValueOnce([sample('1', { sourceVersion: 3 })]);
    await click(root, '刷新候选');
    expect(selection().selectedRowKeys).toEqual([]);
    let resolve!: (data: FeeSource[]) => void;
    api.sources
      .mockReturnValueOnce(
        new Promise<FeeSource[]>((done) => {
          resolve = done;
        })
      )
      .mockResolvedValueOnce([sources[2]]);
    await search('旧');
    await search('新');
    resolve([sources[0]]);
    await settle();
    expect(rows()).toEqual([sources[2]]);
  });
  it('同一查询刷新后已被占用的候选自动移除，权限拒绝也不能带入旧选择', async () => {
    const { root, rows, pick, selection, choose } = await mount();
    await pick(0, 1);
    api.sources.mockResolvedValueOnce([sources[1]]);
    await click(root, '刷新候选');
    expect(rows()).toHaveLength(1);
    expect(selection().selectedRowKeys).toEqual([sources[1].sourceLineId]);
    api.sources.mockRejectedValueOnce({ response: { status: 403 } });
    await click(root, '刷新候选');
    expect(selection().selectedRowKeys).toEqual([]);
    expect(choose).not.toHaveBeenCalled();
    expect(api.error).toHaveBeenCalledTimes(1);
  });
  it('单选可通过单选框直接带入，隐藏来源单号列不影响操作', async () => {
    const { root, pick, choose, selection, table, last } = await mount({ single: true, settings: true });
    await vi.waitFor(() => expect(last('operator').tableId).toBe(31469));
    last('operator').onPreferences([{ columnKey: 'sourceNumber', sort: 1, showFlag: false }]);
    await settle();
    expect(table().columns.map((column: { dataIndex: string }) => column.dataIndex)).not.toContain('sourceNumber');
    expect(content(root)).not.toContain('出库#');
    expect(selection().type).toBe('radio');
    await pick(1);
    await click(root, '带入');
    expect(choose).toHaveBeenCalledWith([sources[1]]);
  });
  it('车间任务的表头排序和筛选按原始字段发给服务端，切换页清除当前行', async () => {
    const { root, pick, rows, header, last, choose } = await mount({ kind: '费用申请', single: true });
    expect(rows()[0].sourceId).toBe('9');
    await pick(0);
    header('quantity').onSort();
    await settle();
    header('sourceNumber').onFilter('检验9');
    await settle();
    expect(api.page).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageNum: 1,
        headerSort: { field: 'inspectionQty', asc: true },
        headerFilters: [{ field: 'number', value: '检验9' }],
      })
    );
    last('pagination').onChange(2, last('pagination')['page-size']);
    await settle();
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 2 }));
    await click(root, '检验9');
    expect(choose).toHaveBeenCalledWith([expect.objectContaining({ sourceId: '9', quantity: '9' })]);
  });
  it('会话退出后，原窗口点选与带入均失效', async () => {
    const { root, pick, choose } = await mount();
    await pick(0);
    auth.current = false;
    await click(root, '带入已选（1）');
    expect(choose).not.toHaveBeenCalled();
  });
});

describe('整单来源、合票和分摊明细', () => {
  it('合票一次带入多行，后续补行不覆盖已改申报价；保存仅含真实来源，不复制后端数值', async () => {
    const { root, mode, pick, draft, nodes } = await mount({ form: true });
    await mode();
    await click(root, '添加出库货品');
    await pick(0, 1);
    await click(root, '带入已选（2）');
    expect(draft().invoiceLines).toEqual(sources.slice(0, 2));
    expect(draft().quantity).toBe('0.200002');
    expect(draft().declarePrice).toBe('100.000000');
    nodes('input-number')[0].props['onUpdate:value']('100.000001');
    await click(root, '添加出库货品');
    await pick(2);
    await click(root, '带入已选（1）');
    expect(draft().declarePrice).toBe('100.000001');
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith({
      kind: invoice,
      sourceId: sources[0].sourceId,
      sourceVersion: 0,
      sourceLineIds: sources.map((row) => row.sourceLineId),
      declarePrice: '100.000001',
    });
  });
  it('分摊按体积精确试算，表头排序中录入不跳行，筛掉的旧选择不能删除', async () => {
    const id = '9007199254740997';
    const lots = [lot(id), lot('7'), lot('5')];
    api.sources.mockResolvedValue(lots);
    const { root, last, nodes, mode, pick, rows, draft, header, selection } = await mount({ form: true });
    last('select').onChange(incoming);
    await settle();
    await mode();
    nodes('input-number')[0].props['onUpdate:value']('10.00');
    await click(root, '添加入库批次');
    await pick(0, 1, 2);
    await click(root, '带入已选（3）');
    const fields = () => nodes('input-number').filter((n) => n.props['aria-label']?.includes('体积'));
    fields().forEach((input) => input.props['onUpdate:value']('1'));
    await settle();
    expect(content(root)).toContain('总体积 3 立方米');
    expect(content(root)).toContain('3.34');
    header('volume').onSort();
    await settle();
    fields()[0].props.onFocus();
    fields()[0].props['onUpdate:value']('2');
    await settle();
    expect(rows()[0].sourceId).toBe(id);
    fields()[0].props.onBlur();
    await settle();
    expect(rows()[2].sourceId).toBe(id);
    expect(draft().allocations.map((row: { volume: string }) => row.volume)).toEqual(['2', '1', '1']);
    await pick(0, 2);
    header('sourceNumber').onFilter('入库7');
    await settle();
    expect(selection().selectedRowKeys).toEqual(['7']);
    await click(root, '移除所选（1）');
    expect(draft().allocations.map((row: FeeSource) => row.sourceId)).toEqual([id, '5']);
    await click(root, '查看全部并恢复原序');
    expect(rows()).toHaveLength(2);
    expect(content(root)).toContain('6.67');
  });
  it('撤销合票最后一行时清空单头；已选来源切换方式需确认，取消仍保有原输入', async () => {
    const { root, mode, pick, draft } = await mount({ form: true });
    await mode();
    await click(root, '添加出库货品');
    await pick(0, 1);
    await click(root, '带入已选（2）');
    await mode();
    expect(content(root)).toContain('切换后会清除');
    const cancel = all(root).find((item) => item.type === 'modal')!;
    await click(cancel, '取消');
    expect(draft().invoiceLines).toHaveLength(2);
    await pick(0, 1);
    await click(root, '移除所选（2）');
    expect(draft().quantity).toBeUndefined();
    expect(draft().sourceId).toBeUndefined();
    expect(draft().declarePrice).toBeUndefined();
    await click(root, '添加出库货品');
    await pick(0, 1);
    await click(root, '带入已选（2）');
    await mode();
    await click(root, '确定切换');
    expect(draft().invoiceLines).toBeUndefined();
    expect(draft().sourceId).toBeUndefined();
  });
  it('撤销选择权后关闭候选，异步结果不得回填或保存', async () => {
    let resolve!: (data: FeeSource[]) => void;
    api.sources.mockReturnValueOnce(
      new Promise<FeeSource[]>((done) => {
        resolve = done;
      })
    );
    const { root, nodes, mode, draft } = await mount({ form: true });
    await mode();
    await click(root, '添加出库货品');
    auth.denied.add('finance:tradefee:source');
    await settle();
    resolve(sources);
    await settle();
    expect(nodes('modal')).toHaveLength(0);
    expect(draft().invoiceLines).toHaveLength(0);
    await click(root, '保存');
    expect(api.save).not.toHaveBeenCalled();
  });
  it('无出库单位查看权不能切换合票，也看不到单行候选中的单位', async () => {
    auth.denied.add('stockSale.unit');
    const { root, mode, draft, table } = await mount({ form: true });
    await mode();
    expect(draft().invoiceLines).toBeUndefined();
    await click(root, '选择待开票');
    expect(table().columns.map((item: { dataIndex: string }) => item.dataIndex)).not.toContain('unit');
    await click(root, '出库#1');
    expect(draft().sourceLineId).toBe(sources[0].sourceLineId);
  });
  it('已保存的合票记录可整表回看，禁止增删来源和修改试算体积', async () => {
    api.detail.mockResolvedValue({ id: '1', kind: invoice, status: '草稿', version: 0, invoiceLines: sources });
    const { root, rows, selection } = await mount({ form: true, id: '1' });
    expect(rows()).toEqual(sources);
    expect(content(root)).not.toContain('添加出库货品');
    expect(content(root)).not.toContain('移除所选');
    expect(selection()).toBeUndefined();
  });
  it('不满足入库查询和库存权限不能获取批次，切换登录销毁嵌套选择器', async () => {
    auth.denied.add('supply:inbound:inventory');
    const { root, mode, nodes, last } = await mount({ form: true });
    expect(content(root)).not.toContain(incoming);
    await mode();
    await click(root, '添加出库货品');
    expect(nodes('modal')).toHaveLength(1);
    auth.current = false;
    await settle();
    expect(nodes('modal')).toHaveLength(0);
    expect(last('panel').open).toBe(false);
    expect(api.save).not.toHaveBeenCalled();
  });
});
