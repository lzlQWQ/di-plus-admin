import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { batchIssue } from '/@/views/business/finance/tradefee/components/source-selection';
import type { FeeSource } from '/@/api/business/finance/tradefee/tradefee-model';
import SourcePicker from '/@/views/business/finance/tradefee/components/source-picker.vue';
import TradeForm from '/@/views/business/finance/tradefee/form.vue';

const api = vi.hoisted(() => ({
  sources: vi.fn(),
  importOrigin: vi.fn(),
  page: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  save: vi.fn(),
  review: vi.fn(),
  detail: vi.fn(),
  error: vi.fn(),
  reloadList: vi.fn(),
  loadFields: vi.fn(),
  capture: vi.fn(),
  restore: vi.fn(),
  reset: vi.fn(),
}));
const auth = reactive({ current: true, denied: new Set<string>() });
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => auth.current }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('/@/api/business/finance/tradefee/tradefee-api', () => ({ tradeFeeApi: api }));
vi.mock('/@/api/business/finance/importbill/importbill-api', () => ({ importBillApi: { origin: api.importOrigin } }));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: container('reference-values') }));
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
  useInlineFields: () => {
    const values = ref({});
    const ready = ref(true);
    const problem = ref('');
    return {
      async load(id?: string, version?: number, copy?: boolean, detail?: { extensions?: object }, editable?: boolean) {
        ready.value = false;
        problem.value = await api.loadFields(id, version, copy, detail, editable) ?? '';
        values.value = detail?.extensions ?? {};
        ready.value = !problem.value;
      },
      discardLoad: vi.fn(),
      ready,
      dirty: ref(false),
      problem,
      design: { values, schema: ref({}), reset: () => { values.value = {}; } },
      validate: () => true,
      attach: (value: object) => value,
    };
  },
}));
vi.mock('/@/components/business/design/value-rule', () => ({ mainViolation: vi.fn() }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots, expose }) {
      expose({ captureScroll: () => { api.capture(); return api.restore; }, resetChanges: api.reset });
      return () => h('panel', attrs, [...(slots.default?.() ?? []), ...(slots.footer?.() ?? [])]);
    },
  }),
}));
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
  api.importOrigin.mockResolvedValue(null);
  api.sources.mockResolvedValue(sources);
  api.page.mockResolvedValue({ data: { list: [{ id: '9', number: '检验9', inspectionQty: '9', version: 1 }], total: 56 } });
});
afterEach(() => unmount?.());

async function mount(
  opts: { form?: boolean; id?: string; kind?: string; single?: boolean; existing?: FeeSource[]; settings?: boolean; itemized?: boolean } = {}
) {
  const choose = vi.fn(),
    cancel = vi.fn();
  const root = node('root');
  const props = {
    kind: opts.kind ?? invoice,
    showUnit: true,
    itemized: opts.itemized,
    existing: opts.single ? undefined : opts.existing ?? [],
    onChoose: choose,
    onCancel: cancel,
  };
  const app = opts.form ? renderer.createApp(TradeForm, { onReloadList: api.reloadList }) : renderer.createApp(SourcePicker, props);
  if (opts.settings) app.config.globalProperties.$privilege = () => true;
  for (const name of [
    'spin',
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
              h(
                'tr',
                cols.map((column) => h('td', slots.bodyCell?.({ column, record, text: record[column.dataIndex] }) ?? []))
              )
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
  const mode = async (value = last('radio-group').value === 'merged' ? 'single' : 'merged') => {
    last('radio-group').onChange({ target: { value } });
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
    api.save.mockResolvedValue('9223372036854775801');
    api.detail.mockResolvedValue({
      ...draft(), id: '9223372036854775801', kind: invoice, version: 0, number: 'DEMO-001', status: '草稿',
    });
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith({
      kind: invoice,
      sourceId: sources[0].sourceId,
      sourceVersion: 0,
      sourceLineIds: sources.map((row) => row.sourceLineId),
      declarePrice: '100.000001',
    });
    expect(draft().id).toBe('9223372036854775801');
    expect(draft().number).toBe('DEMO-001');
    expect(content(root)).not.toContain('添加出库货品');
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
  it('分摊以服务端返回的首张费用单回读，再保存只修改该张，不能重新分摊', async () => {
    const id = '9007199254740997';
    api.sources.mockResolvedValue([lot('9'), lot('5')]);
    const { root, last, nodes, mode, pick, draft } = await mount({ form: true });
    last('select').onChange(incoming);
    await settle();
    await mode();
    const data = {
      voyage: '演示航次', departurePortId: '3', arrivalPortId: '4', feeId: '7', feeAmount: '10.00',
    };
    nodes('input')[0].props['onUpdate:value'](data.voyage);
    for (const [index, key] of (['departurePortId', 'arrivalPortId', 'feeId'] as const).entries()) {
      nodes('common')[index].props['onUpdate:value'](data[key]);
    }
    nodes('input-number')[0].props['onUpdate:value'](data.feeAmount);
    await click(root, '添加入库批次');
    await pick(0, 1);
    await click(root, '带入已选（2）');
    nodes('input-number').filter((n) => n.props['aria-label']?.includes('体积')).forEach((n) => n.props['onUpdate:value']('2'));
    await settle();
    api.save.mockResolvedValue(id);
    const first = {
      ...data, id, kind: incoming, version: 0, status: '草稿', sourceId: '5', number: 'DEMO-001', allocationNumber: 'DEMO-001',
      volume: '2', totalVolume: '4', feeAmount: '5.00', allocationTotal: '10.00',
    };
    api.detail.mockResolvedValueOnce(first);
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ ...data, allocations: expect.any(Array) }));
    expect(api.detail).toHaveBeenCalledWith(id);
    expect(api.importOrigin).toHaveBeenCalledExactlyOnceWith(id);
    expect(content(root)).not.toContain('重新读取来源');
    expect(last('panel')).toMatchObject({ open: true, dirty: false });
    expect(draft()).toMatchObject(first);
    expect(draft().allocations).toBeUndefined();
    expect(nodes('alert').some((n) => n.props.message.includes('分摊生成 2 张费用单'))).toBe(true);
    expect(nodes('input-number')[0].props.disabled).toBe(true);
    last('textarea')['onUpdate:value']('核对首批');
    api.detail.mockResolvedValueOnce({ ...first, version: 1, remark: '核对首批' });
    await settle();
    await click(root, '保存');
    expect(api.save).toHaveBeenLastCalledWith({ id, version: 0, remark: '核对首批' });
    expect(draft().version).toBe(1);
  });
  it('已有关联的进口费用按本单主键读取来源，撤销来源查看权后清除单号与扩展资料', async () => {
    const id = '9007199254740997';
    const bill = { id: '9007199254740998', number: 'DEMO-IMPORT-01' };
    api.detail.mockResolvedValue({ id, version: 2, status: '草稿', kind: incoming, sourceId: '5', number: 'DEMO-FEE-01' });
    api.importOrigin.mockResolvedValue(bill);
    const { root, nodes } = await mount({ form: true, id });
    expect(api.importOrigin).toHaveBeenCalledExactlyOnceWith(id);
    expect(content(root)).toContain(bill.number);
    expect(nodes('reference-values').some((n) => n.props.source === 'financeImportBill' && n.props.id === bill.id)).toBe(true);
    auth.denied.add('financeImportBill.fees');
    await settle();
    expect(content(root)).not.toContain(bill.number);
    expect(nodes('reference-values').some((n) => n.props.source === 'financeImportBill')).toBe(false);
    expect(api.importOrigin).toHaveBeenCalledTimes(1);
    expect(api.save).not.toHaveBeenCalled();
  });
  it.each(['finance:importbill:query', 'financeImportBill.number', 'financeImportBill.fees', 'financeTradeFee.number'])(
    '缺少 %s 时不发起费用反查',
    async (permission) => {
      auth.denied.add(permission);
      const id = '9007199254740997';
      api.detail.mockResolvedValue({ id, version: 1, status: '草稿', kind: incoming, number: 'DEMO-FEE-02' });
      const { root, draft } = await mount({ form: true, id });
      expect(draft().id).toBe(id);
      expect(api.importOrigin).not.toHaveBeenCalled();
      expect(content(root)).not.toContain('重新读取来源');
    }
  );
  it('费用申请可以独立建单，有新增但无修改权时保存后留在原单只读', async () => {
    auth.denied.add('finance:tradefee:update');
    const { root, last, nodes, draft } = await mount({ form: true });
    last('select').onChange('费用申请');
    await settle();
    last('common')['onUpdate:value']('8');
    last('input-number')['onUpdate:value']('1.23');
    last('textarea')['onUpdate:value']('外贸费用演示');
    await settle();
    const body = { kind: '费用申请', feeId: '8', feeAmount: '1.23', remark: '外贸费用演示' };
    const row = { ...body, id: '19', status: '草稿', version: 0, number: 'DEMO-EX-19' };
    api.save.mockResolvedValueOnce(row.id);
    api.detail.mockResolvedValueOnce(row);
    const save = nodes('button').find((n) => content(n).trim() === '保存')!.props.onClick;
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith(body);
    expect(api.loadFields).toHaveBeenLastCalledWith(row.id, row.version, false, row, false);
    expect(last('panel')).toMatchObject({ open: true, title: row.number, dirty: false });
    expect(draft()).toMatchObject(row);
    expect(last('textarea').disabled).toBe(true);
    expect(nodes('button').some((n) => content(n).trim() === '保存')).toBe(false);
    await save();
    expect(api.save).toHaveBeenCalledOnce();
  });
  it('新增成功未返回主键时保留保存结果，旧按钮也不能再次新增', async () => {
    const { root, last, nodes } = await mount({ form: true });
    await click(root, '选择待开票');
    await click(root, '出库#1');
    api.save.mockResolvedValueOnce(undefined);
    const save = nodes('button').find((n) => content(n).trim() === '保存')!.props.onClick;
    await click(root, '保存');
    expect(last('panel').open).toBe(true);
    expect(nodes('alert').some((n) => n.props.message.includes('已保存'))).toBe(true);
    expect(api.detail).not.toHaveBeenCalled();
    expect(api.reset).not.toHaveBeenCalled();
    await save();
    expect(api.save).toHaveBeenCalledOnce();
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

describe('分行计价整单交互', () => {
  const items = sources.map((row, i) => ({
    ...row,
    sourceId: '900719925474099' + (i + 1),
    sourceVersion: i,
    quantity: '1',
    price: String(12 + i),
    customerName: '示例客户',
    customerId: '9007199254740997',
    currencyCode: 'CNY',
  }));
  const saved = {
    id: '17',
    version: 9,
    kind: invoice,
    status: '草稿',
    itemized: true,
    verified: false,
    invoiceItems: items.map((row) => ({ ...row, declarePrice: row.price, amount: row.price })),
  };
  beforeEach(() => {
    api.sources.mockResolvedValue(items);
    api.detail.mockResolvedValue(saved);
    api.save.mockResolvedValue(saved.id);
  });
  it('跨单异价带入后可在整表编辑，补行、取消切换均保留手改，隐藏行先复核再保存', async () => {
    const { root, mode, pick, draft, nodes, header, rows } = await mount({ form: true });
    await mode('itemized');
    await click(root, '添加出库货品');
    expect(api.sources).toHaveBeenCalledWith(invoice, '', true);
    await pick(0, 1);
    await click(root, '带入已选（2）');
    expect(api.sources).toHaveBeenLastCalledWith(
      invoice,
      '',
      true,
      items.slice(0, 2).map((row) => row.sourceLineId)
    );
    expect(draft().invoiceItems).toHaveLength(2);
    expect(content(root)).toContain('合计金额 25.00');
    const price = nodes('input-number').find((n) => n.props['aria-label'] === '出库#1 申报价')!;
    const reason = nodes('textarea').find((n) => n.props['aria-label'] === '出库#1 差异说明')!;
    price.props['onUpdate:value']('30.228');
    reason.props['onUpdate:value']('合同变更');
    await settle();
    await click(root, '添加出库货品');
    await pick(2);
    await click(root, '带入已选（1）');
    expect(api.sources).toHaveBeenLastCalledWith(
      invoice,
      '',
      true,
      items.map((row) => row.sourceLineId)
    );
    await mode('single');
    expect(content(root)).toContain('切换后会清除');
    await click(nodes('modal')[0], '取消');
    expect(content(root)).toContain('合计金额 57.23');
    header('goods').onFilter('货品3');
    await settle();
    expect(rows()).toHaveLength(1);
    await click(root, '保存');
    expect(api.save).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(3);
    api.detail.mockResolvedValueOnce({
      ...saved, invoiceItems: saved.invoiceItems.map((row, index) => index ? row : { ...row, declarePrice: '30.228', remark: '合同变更', amount: '30.23' }),
    });
    await click(root, '保存');
    const keys = items.map(({ sourceId, sourceLineId, sourceVersion, currencyCode }) => ({ sourceId, sourceLineId, sourceVersion, currencyCode }));
    expect(api.save).toHaveBeenCalledWith({
      kind: invoice,
      invoiceItems: [{ ...keys[0], declarePrice: '30.228', remark: '合同变更' }, keys[1], keys[2]],
    });
    expect(draft().id).toBe(saved.id);
    expect(content(root)).toContain('合计金额 57.23');
    expect(api.reloadList).toHaveBeenCalledWith(saved.id);
  });
  it('新建后留在同一面板，以回读后的单号、主键、扩展和服务端版本为准，再保存改第二行', async () => {
    const id = '9223372036854775806';
    const { root, nodes, last, mode, pick, draft, header, rows } = await mount({ form: true });
    const panel = nodes('panel').at(-1);
    await mode('itemized');
    await click(root, '添加出库货品');
    await pick(0, 1, 2);
    await click(root, '带入已选（3）');
    header('declarePrice').onSort();
    await settle();
    header('declarePrice').onSort();
    await settle();
    expect(rows()[0].sourceLineId).toBe(items[2].sourceLineId);
    const first = { ...saved, id, version: 4, number: 'F-123', extensions: { '项目': ['默认'] } };
    api.save.mockResolvedValue(id);
    api.detail.mockResolvedValueOnce(first);
    const save = nodes('button').find((n) => content(n).trim() === '保存')!.props.onClick;
    await save();
    await settle();
    expect(api.capture).toHaveBeenCalledOnce();
    expect(api.restore).toHaveBeenCalledOnce();
    expect(api.reset).toHaveBeenCalledOnce();
    expect(api.loadFields).toHaveBeenLastCalledWith(id, 4, false, first, true);
    expect(api.reloadList).toHaveBeenCalledWith(id);
    expect(nodes('panel').at(-1)).toBe(panel);
    expect(last('panel')).toMatchObject({ open: true, dirty: false, title: 'F-123' });
    expect(draft()).toMatchObject(first);
    expect(rows()[0].sourceLineId).toBe(items[2].sourceLineId);
    await save();
    expect(api.save).toHaveBeenCalledOnce();
    nodes('input-number').find((n) => n.props['aria-label'] === '出库#2 申报价')!.props['onUpdate:value']('16.5');
    await settle();
    api.detail.mockResolvedValueOnce({
      ...first, version: 7, status: '已提交', extensions: { '项目': ['最新'] },
      invoiceItems: first.invoiceItems.map((row, index) => index === 1 ? { ...row, declarePrice: '16.5', amount: '16.50' } : row),
    });
    await click(root, '保存');
    expect(api.save).toHaveBeenLastCalledWith({ id, version: 4, invoiceItems: [{ sourceLineId: items[1].sourceLineId, declarePrice: '16.5' }] });
    expect(last('panel')).toMatchObject({ open: true, dirty: false });
    expect(draft()).toMatchObject({ id, version: 7, extensions: { '项目': ['最新'] } });
    expect(api.loadFields).toHaveBeenLastCalledWith(id, 7, false, expect.anything(), false);
    expect(nodes('button').some((n) => content(n).trim() === '保存')).toBe(false);
    expect(api.restore).toHaveBeenCalledTimes(2);
  });
  it.each([undefined, '', 17, '0', '18'])('写入成功却未返回有效的当前主键 %s，锁定并提示，不能重新提交', async (result) => {
    const { root, nodes, last, draft } = await mount({ form: true, id: '17' });
    last('textarea')['onUpdate:value']('本次说明');
    await settle();
    api.save.mockResolvedValueOnce(result);
    const save = nodes('button').find((n) => content(n).trim() === '保存')!.props.onClick;
    expect(await save()).toBe(false);
    await settle();
    expect(last('panel')).toMatchObject({ open: true, dirty: false });
    expect(api.detail).toHaveBeenCalledOnce();
    expect(api.success).toHaveBeenCalledWith('已保存');
    expect(nodes('alert').some((n) => n.props.message.includes('已保存'))).toBe(true);
    expect(content(root)).not.toContain('重新读取');
    expect(draft().invoiceItems).toBeUndefined();
    await save();
    expect(api.save).toHaveBeenCalledOnce();
    expect(api.reset).not.toHaveBeenCalled();
  });
  it.each(['断网', '版本未更新', '错单', '字段失败', '无权读取'])('写入后回读遇到%s，保留窗口。重新读取不重发原请求', async (mode) => {
    const { root, last, nodes, draft } = await mount({ form: true, id: '17' });
    last('textarea')['onUpdate:value']('本次说明');
    await settle();
    const result = { ...saved, version: 10, remark: '本次说明' };
    if (mode === '断网') api.detail.mockRejectedValueOnce(new Error('timeout'));
    if (mode === '无权读取') api.detail.mockRejectedValueOnce({ response: { status: 403 } });
    if (mode === '错单') api.detail.mockResolvedValueOnce({ ...result, id: '18' });
    if (mode === '字段失败') {
      api.detail.mockResolvedValueOnce(result);
      api.loadFields.mockResolvedValueOnce('动态字段读取失败');
    }
    await click(root, '保存');
    expect(last('panel')).toMatchObject({ open: true, dirty: false });
    expect(nodes('alert').some((n) => n.props.message.includes('已保存'))).toBe(true);
    expect(draft().invoiceItems).toBeUndefined();
    expect(api.reset).not.toHaveBeenCalled();
    api.detail.mockResolvedValueOnce(result);
    await click(root, '重新读取');
    expect(api.save).toHaveBeenCalledOnce();
    expect(api.detail).toHaveBeenCalledTimes(3);
    expect(api.reset).toHaveBeenCalledOnce();
    expect(last('panel')).toMatchObject({ open: true, dirty: false });
    expect(draft()).toMatchObject(result);
  });
  it('回读期间禁止再提交，切换会话后晚到的详情不得出现在新会话', async () => {
    const { last, nodes, draft } = await mount({ form: true, id: '17' });
    last('textarea')['onUpdate:value']('备注');
    await settle();
    let resolve!: (row: object) => void;
    api.detail.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const save = nodes('button').find((n) => content(n).trim() === '保存')!.props.onClick;
    const pending = save();
    await settle();
    expect(last('panel').busy).toBe(true);
    await save();
    expect(api.save).toHaveBeenCalledOnce();
    auth.current = false;
    await settle();
    resolve({ ...saved, version: 10, remark: '备注' });
    await pending;
    await settle();
    expect(last('panel').open).toBe(false);
    expect(draft().invoiceItems).toBeUndefined();
    expect(api.reset).not.toHaveBeenCalled();
    expect(api.reloadList).not.toHaveBeenCalled();
  });
  it('带入前重新核对占用，失效选择自动取消，仍有效的勾选保留', async () => {
    const { root, pick, selection, choose } = await mount({ itemized: true });
    await pick(0, 1);
    api.sources.mockResolvedValueOnce([items[0]]);
    await click(root, '带入已选（2）');
    expect(choose).not.toHaveBeenCalled();
    expect(selection().selectedRowKeys).toEqual([items[0].sourceLineId]);
    await click(root, '带入已选（1）');
    expect(choose).toHaveBeenCalledWith([items[0]]);
  });
  it('已在草稿的来源被其他票占用时拒绝增补，不能覆盖原行', async () => {
    const { root, pick, choose } = await mount({ itemized: true, existing: [items[0]] });
    await pick(1);
    api.sources.mockResolvedValueOnce([items[1]]);
    await click(root, '带入已选（1）');
    expect(choose).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('草稿第 1 行'));
  });
  it('复核中双击不能重复带入，取消后忽略迟到的成功响应', async () => {
    let done!: (rows: FeeSource[]) => void;
    const { root, pick, choose, cancel } = await mount({ itemized: true });
    await pick(0, 1);
    api.sources.mockReturnValueOnce(
      new Promise<FeeSource[]>((resolve) => {
        done = resolve;
      })
    );
    const ok = all(root).find((n) => n.props.onClick && content(n).trim() === '带入已选（2）')!.props.onClick;
    const first = ok();
    await ok();
    expect(api.sources).toHaveBeenCalledTimes(2);
    await click(root, '取消');
    done(items);
    await first;
    expect(cancel).toHaveBeenCalledOnce();
    expect(choose).not.toHaveBeenCalled();
  });
  it('复核拒绝授权清空选择，币种权限撤销关闭候选、阻断提交', async () => {
    const { root, mode, pick, nodes, draft } = await mount({ form: true });
    await mode('itemized');
    await click(root, '添加出库货品');
    await pick(0, 1);
    api.sources.mockRejectedValueOnce({ response: { status: 403 } });
    await click(root, '带入已选（2）');
    expect(content(root)).toContain('查看已选（0）');
    auth.denied.add('basicCurrency.standardId');
    await settle();
    expect(nodes('modal')).toHaveLength(0);
    expect(draft().invoiceItems).toEqual([]);
    const save = nodes('button').find((item) => content(item).trim() === '保存')!;
    expect(save.props.disabled).toBe(true);
    await save.props.onClick();
    expect(api.save).not.toHaveBeenCalled();
  });
  it('缺少日期、币种或客户授权不能进入分行模式，原同价方式仍可用', async () => {
    auth.denied.add('stockSale.date');
    auth.denied.add('basic:currency:query');
    const { mode, draft } = await mount({ form: true });
    await mode('itemized');
    expect(draft().itemized).toBeUndefined();
    await mode('merged');
    expect(draft().invoiceLines).toEqual([]);
  });
  it('已保存分行票禁止增删来源，局部修改不污染原票，保存只提交本行差异', async () => {
    const { root, nodes, selection } = await mount({ form: true, id: '17' });
    expect(selection()).toBeUndefined();
    expect(content(root)).not.toContain('添加出库货品');
    const edits = nodes('input-number').filter((n) => n.props['aria-label']?.includes('申报价'));
    expect(edits).toHaveLength(3);
    edits[1].props['onUpdate:value']('18');
    await settle();
    expect(saved.invoiceItems[1].declarePrice).toBe('13');
    expect(content(root)).toContain('保存后待核价');
    api.detail.mockResolvedValueOnce({
      ...saved, version: 10, invoiceItems: saved.invoiceItems.map((row, i) => i === 1 ? { ...row, declarePrice: '18', amount: '18' } : row),
    });
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith({ id: '17', version: 9, invoiceItems: [{ sourceLineId: items[1].sourceLineId, declarePrice: '18' }] });
    expect(content(root)).not.toContain('保存后待核价');
  });
  it('缺用户可读明细不能退回统一价、增删或执行核价', async () => {
    api.detail.mockResolvedValueOnce({ ...saved, invoiceItems: undefined });
    const { root, nodes } = await mount({ form: true, id: '17' });
    expect(content(root)).not.toContain('保存');
    expect(content(root)).not.toContain('核价');
    expect(nodes('table')).toHaveLength(0);
    expect(nodes('alert').some((node) => node.props.message?.includes('完整的分行计价'))).toBe(true);
  });
  it('作废后仍可回看已授权的原价和说明，不提示待核价或提供保存', async () => {
    api.detail.mockResolvedValueOnce({ ...saved, status: '已作废' });
    const { root, nodes } = await mount({ form: true, id: '17' });
    expect(content(root)).toContain('作废前未核价');
    expect(content(root)).not.toContain('待核价');
    expect(nodes('button').some((n) => content(n).trim() === '保存')).toBe(false);
    expect(nodes('button').some((n) => content(n).trim() === '关闭')).toBe(true);
    expect(nodes('input-number').find((n) => n.props['aria-label'] === '出库#1 申报价')?.props.disabled).toBe(true);
  });
  it('授权撤销后不可静默丢掉已经输入的行价，失去明细查看权则关闭操作', async () => {
    const { root, nodes } = await mount({ form: true, id: '17' });
    const price = nodes('input-number').find((n) => n.props['aria-label']?.includes('申报价'))!;
    price.props['onUpdate:value']('28');
    auth.denied.add('finance:tradefee:refresh');
    await settle();
    await click(root, '保存');
    expect(api.save).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('申报价权限'));
    auth.denied.add('financeTradeFee.amount');
    await settle();
    expect(nodes('table')).toHaveLength(0);
    expect(content(root)).not.toContain('保存');
  });
  it('核价逐行要求价差说明，票头事由不替代。允许无改价权者按权限仅补行说明', async () => {
    api.detail.mockResolvedValueOnce({
      ...saved,
      remark: '通用事由',
      invoiceItems: saved.invoiceItems.map((r, i) => (i === 1 ? { ...r, declarePrice: '18', amount: '18' } : r)),
    });
    auth.denied.add('finance:tradefee:refresh');
    const { root, nodes } = await mount({ form: true, id: '17' });
    await click(root, '核价');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('第 2 行'));
    expect(nodes('modal')).toHaveLength(0);
    expect(api.review).not.toHaveBeenCalled();
    expect(nodes('input-number').find((n) => n.props['aria-label'] === '出库#2 申报价')!.props.disabled).toBe(true);
    nodes('textarea')
      .find((n) => n.props['aria-label'] === '出库#2 差异说明')!
      .props['onUpdate:value']('已对账');
    await settle();
    api.detail.mockResolvedValueOnce({
      ...saved, version: 10, invoiceItems: saved.invoiceItems.map((r, i) => i === 1 ? { ...r, declarePrice: '18', amount: '18', remark: '已对账' } : r),
    });
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith({ id: '17', version: 9, invoiceItems: [{ sourceLineId: items[1].sourceLineId, remark: '已对账' }] });
  });
  it('修改申报前明确告知覆盖所有手改，操作继续沿用整票版本', async () => {
    const { root } = await mount({ form: true, id: '17' });
    await click(root, '刷新申报价');
    expect(content(root)).toContain('覆盖全部货品行');
    await click(root, '确定');
    expect(api.review).toHaveBeenCalledWith('refresh', { id: '17', version: 9 });
  });
  it('来源原价有十位小数时仍可回读、作废，不在控件失焦时强制改成六位', async () => {
    const price = '1.1234567891';
    api.detail.mockResolvedValueOnce({
      ...saved,
      invoiceItems: [{ ...saved.invoiceItems[0], price, declarePrice: price, amount: '1.12' }, saved.invoiceItems[1]],
    });
    const { root, nodes } = await mount({ form: true, id: '17' });
    const priceBox = nodes('input-number').find((row) => row.props['aria-label'] === '出库#1 申报价')!;
    expect(priceBox.props.value).toBe(price);
    expect(priceBox.props.precision).toBeUndefined();
    await click(root, '作废');
    await click(root, '确定');
    expect(api.review).toHaveBeenCalledWith('void', { id: '17', version: 9 });
  });
  it.each([{ code: 30004 }, { code: 'ECONNABORTED' }])('提交结果未明保留整表和手改以供核对，禁止再次触发保存 %o', async (error) => {
    api.save.mockRejectedValueOnce(error);
    const { root, nodes, last, draft, mode, pick } = await mount({ form: true });
    await mode('itemized');
    await click(root, '添加出库货品');
    await pick(0, 1);
    await click(root, '带入已选（2）');
    const price = nodes('input-number').find((row) => row.props['aria-label'] === '出库#1 申报价')!;
    const edit = price.props['onUpdate:value'];
    edit('30');
    await settle();
    const button = () => nodes('button').find((row) => content(row).trim() === '保存')!;
    const save = button().props.onClick;
    await click(root, '保存');
    expect(last('panel').open).toBe(true);
    expect(nodes('alert').some((n) => n.props.message.includes('提交结果未明'))).toBe(true);
    expect(button().props.disabled).toBe(true);
    expect(nodes('input-number').find((row) => row.props['aria-label'] === '出库#1 申报价')!.props.disabled).toBe(true);
    edit('55');
    await save();
    expect(draft().invoiceItems).toHaveLength(2);
    expect(draft().invoiceItems[0].declarePrice).toBe('30');
    expect(api.save).toHaveBeenCalledTimes(1);
  });
  it('明确授权冲突关闭窗口、清空敏感内容，不继续展示旧权限数据', async () => {
    api.save.mockRejectedValueOnce({ response: { data: { code: 30038 } } });
    const { root, nodes, last, draft } = await mount({ form: true, id: '17' });
    nodes('textarea')
      .find((n) => n.props['aria-label'] === '出库#2 差异说明')!
      .props['onUpdate:value']('新说明');
    await settle();
    await click(root, '保存');
    expect(last('panel').open).toBe(false);
    expect(draft().invoiceItems).toBeUndefined();
  });
});
