import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import * as Vue from 'vue';
import { defineComponent, h, ssrContextKey } from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import type { Adjustments } from '/@/api/business/cooperation/adjustment/adjustment-model';
import type { DocumentRow } from '/@/api/business/cooperation/cooperation-api';
import { amount, adjustmentKind, initial, rights, validate } from '/@/components/business/cooperation/adjustment/draft';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Form from '/@/components/business/cooperation/adjustment/form.vue';
import CraftGrid from '/@/components/business/cooperation/adjustment/components/craft-grid.vue';
import { useRowColumns } from '/@/components/business/design/row-columns';
import { PAGE_SIZE } from '/@/constants/common-const';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  denied: new Set<string>(),
  warning: vi.fn(),
  confirm: vi.fn(),
  reload: vi.fn(),
  current: true,
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (name: string) => !api.denied.has(name),
    canViewField: (_: string, key: string) => !api.denied.has(key),
    canEditField: (_: string, key: string) => !api.denied.has('edit.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({
  message: { warning: api.warning, success: vi.fn() },
  Modal: { confirm: api.confirm },
  theme: { useToken: () => ({ token: Vue.ref({}) }) },
}));
vi.mock('@ant-design/icons-vue', () => ({ DownOutlined: () => null, UpOutlined: () => null, PlusOutlined: () => null }));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/page-design', async (importOriginal) => ({
  ...(await importOriginal<typeof import('/@/components/business/design/page-design')>()),
  useDesign: () => ({ designing: Vue.ref(false) }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('currency') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('files') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        h('panel', attrs, [slots.default?.(), slots.footer?.({ close: vi.fn() })]),
  }),
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const original = {
  id: '9007199254740993001',
  version: 0,
  status: 'APPROVED',
  extraFee: '1.23',
  contractName: '采购条款',
  lines: [
    { id: '9007199254740993002', lineType: 'OUTPUT', quantity: '10', price: '2', styleName: '外发款' },
    { id: '9007199254740993003', lineType: 'BOM', quantity: '50', price: '20', materialName: '用料' },
  ],
};
const [output, material] = original.lines;
const data: Adjustments = {
  version: 0,
  contractTemplate: '合同模板',
  history: [],
  limits: [
    { lineId: output.id, minimum: '0' },
    { lineId: material.id, minimum: '8.5' },
  ],
};
const extra = { ...output, id: '9007199254740993004', styleName: '夏款', quantity: '3' };
const locked = { ...output, id: '9007199254740993005', styleName: '秋款', quantity: '1' };
const multiple = { ...original, lines: [...original.lines, extra, locked] };
const multiBook: Adjustments = {
  ...data,
  limits: [...data.limits, { lineId: extra.id, minimum: '0' }, { lineId: locked.id, minimum: '1' }],
  history: [
    {
      id: '71',
      status: 'APPROVED',
      lines: [
        {
          lineId: output.id,
          crafts: [
            { id: '91', name: '车缝', price: '2.11' },
            { id: '92', name: '包装', price: '2.2' },
          ],
        },
        { lineId: locked.id, crafts: [{ id: '93', name: '锁边', price: '2' }] },
      ],
    },
  ],
};
function setupDraft(book: Adjustments = data) {
  const access = rights('process');
  const draft = initial(original, book, access);
  draft.reason = '修改交付计划';
  const save = () => validate(original, initial(original, book, access), draft, access);
  return { draft, save };
}
beforeEach(() => {
  api.denied.clear();
  vi.clearAllMocks();
  api.current = true;
  api.confirm.mockReturnValue({ destroy: vi.fn() });
});
let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

describe('加工调整的差量与权限', () => {
  it('工序动态必填定位到所属真实产出和草稿，未拆价占位、用料不参与工序编号', () => {
    const access = rights('material');
    const base = initial(multiple, data, access);
    const draft = initial(multiple, data, access);
    draft.reason = '核对工序';
    draft.lines[2].crafts.push({ name: '裁剪', price: '0', rowExtensions: { ext_1: ['一车间'] } }, { name: '锁边', price: '1' });
    const columns = useRowColumns({
      resource: 'cooperationMaterial',
      rowFields: Vue.ref([{ field: { active: true, anchor: 'rows.adjustmentCrafts', code: 'ext_1', required: true, name: '车间' }, create: true }]),
    } as unknown as Parameters<typeof useRowColumns>[0]);
    const result = validate(multiple, base, draft, access, columns);
    expect(result).toMatchObject({ tab: 'crafts', lineId: extra.id, error: expect.stringContaining('车间') });
    expect('error' in result && result.craft).toBe(draft.lines[2].crafts[1]);
  });
  it('费用明细按定点合计，附件和币种只传主键，汇率与原币合计不能写回', () => {
    const { draft, save } = setupDraft();
    draft.fees = [
      { name: '包装', amount: '1.00000001' },
      { name: '运费', amount: '0.9' },
    ];
    draft.contractFiles = [{ id: '9007199254740993007', fileName: '合同.pdf', fileUrl: 'private-url' }];
    draft.installments = [{ date: '2027-01-01', currencyId: '9007199254740993008', amount: '21.90000001', rate: '2', foreignAmount: '12' }];
    expect(amount(draft)).toBe('21.90000001');
    expect(save()).toEqual({
      body: {
        id: original.id,
        version: 0,
        reason: draft.reason,
        lines: [],
        fees: draft.fees,
        contractFiles: ['9007199254740993007'],
        installments: [{ date: '2027-01-01', currencyId: '9007199254740993008', amount: '21.90000001' }],
      },
    });
    draft.fees[0].amount = '0';
    expect(save()).toHaveProperty('tab', 'fees');
    draft.contractFiles.push(draft.contractFiles[0]);
    expect(save()).toHaveProperty('tab', 'files');
  });
  it('缺少来源汇率及费用合计权时隐藏派生金额，无权附件不读入草稿', () => {
    api.denied = new Set(['exchangeRate', 'extraFee', 'contractFiles']);
    const { draft } = setupDraft({
      ...data,
      history: [
        {
          id: '5',
          status: 'APPROVED',
          lines: [],
          fees: [{ name: '运费', amount: '1' }],
          contractFiles: [{ id: '55' }],
          installments: [{ date: '2027-01-01', currencyId: '11', amount: '21', rate: '2', foreignAmount: '10.5' }],
        },
      ],
    });
    expect(draft.fees[0].amount).toBeUndefined();
    expect(draft.contractFiles).toEqual([]);
    expect(draft.installments[0].rate).toBeUndefined();
    expect(draft.installments[0].foreignAmount).toBeUndefined();
  });
  it('去掉拆分后可以保留相同的单头费用', () => {
    const { draft, save } = setupDraft({
      ...data,
      history: [{ id: '3', status: 'APPROVED', lines: [], fees: [{ id: '65', name: '包装', amount: '1.23' }] }],
    });
    draft.fees = [];
    expect(save()).toMatchObject({ body: { fees: [], extraFee: '1.23' } });
  });
  it('只发送改动字段，数量与占用比较不经过浮点，允许等于已占用量', () => {
    const { draft, save } = setupDraft();
    expect(save()).toHaveProperty('error');
    draft.lines[1].quantity = '8.49999999';
    expect(save()).toHaveProperty('error', expect.stringContaining('占用'));
    draft.lines[1].quantity = '8.50000000';
    expect(save()).toEqual({ body: { id: original.id, version: 0, reason: draft.reason, lines: [{ lineId: material.id, quantity: '8.5' }] } });
    draft.lines[1].price = '12';
    expect(save()).toHaveProperty('error');
  });
  it('按工价合计计算产出总额，排除用料；按日期、金额及总额核对分期', () => {
    const { draft, save } = setupDraft();
    draft.lines[0].crafts = [
      { name: '锁边', price: '0.30000001' },
      { name: '锁边', price: '1.11' },
    ];
    expect(save()).toHaveProperty('tab', 'crafts');
    draft.lines[0].crafts[1].name = '包装';
    expect(amount(draft)).toBe('15.3300001');
    draft.installments = [
      { date: '2026-12-30', amount: '10' },
      { date: '2026-12-29', amount: '5' },
    ];
    expect(save()).toHaveProperty('tab', 'terms');
    draft.installments[1].date = '2026-12-31';
    expect(save()).toHaveProperty('error', expect.stringContaining('分期合计'));
    draft.installments[1].amount = '5.33000010';
    expect(save()).toMatchObject({ body: { lines: [{ lineId: output.id, crafts: draft.lines[0].crafts }] } });
    draft.lines[1].crafts.push({ name: '裁剪', price: '1' });
    expect(save()).toHaveProperty('error');
  });
  it('工序及付款分期按稳定行键仅提交获授权的新增和修改列，原历史保持不变', () => {
    const book: Adjustments = {
      ...data,
      history: [
        {
          id: '2',
          status: 'APPROVED',
          installments: [{ id: '61', date: '2027-01-01', amount: '21.23', rowExtensions: { ext_3: ['待复核'] } }],
          lines: [
            {
              lineId: output.id,
              crafts: [{ id: '9007199254740993005', name: '锁边', price: '2', rowExtensions: { ext_1: ['原值'], ext_2: ['只读'] } }],
            },
          ],
        },
      ],
    };
    const access = rights('process');
    const base = initial(original, book, access);
    const draft = initial(original, book, access);
    const rowFields = Vue.ref([
      { field: { active: true, anchor: 'rows.adjustmentCrafts', code: 'ext_1' }, create: false, edit: true },
      { field: { active: true, anchor: 'rows.adjustmentCrafts', code: 'ext_2' }, create: true, edit: false },
      { field: { active: true, anchor: 'rows.adjustmentTerms', code: 'ext_3' }, create: false, edit: true },
    ]);
    const columns = useRowColumns({ rowFields } as unknown as Parameters<typeof useRowColumns>[0]);
    draft.reason = '复核';
    draft.lines[0].crafts[0].rowExtensions!.ext_1 = ['新值'];
    draft.lines[0].crafts.push({ name: '订标', price: '0', rowExtensions: { ext_1: ['越权'], ext_2: ['新行'] } });
    draft.installments[0].rowExtensions!.ext_3 = [];
    const result = validate(original, base, draft, access, columns);
    expect(result).toMatchObject({
      body: {
        lines: [
          { lineId: output.id, crafts: [{ id: '9007199254740993005', rowExtensions: { ext_1: ['新值'] } }, { rowExtensions: { ext_2: ['新行'] } }] },
        ],
        installments: [{ id: '61', rowExtensions: { ext_3: [] } }],
      },
    });
    expect(JSON.stringify(result)).not.toContain('越权');
    expect(JSON.stringify(result)).not.toContain('只读');
    expect(book.history[0].lines[0].crafts![0].rowExtensions!.ext_1).toEqual(['原值']);
    expect(base.installments[0].rowExtensions!.ext_3).toEqual(['待复核']);
  });
  it('按行找最近已审拆价，未审内容不能替代已审快照，清除操作传显式空值', () => {
    const { draft, save } = setupDraft({
      ...data,
      history: [
        { id: '3', status: 'REJECTED', contractText: '被驳回', lines: [] },
        { id: '2', status: 'APPROVED', contractText: '已生效', installments: [{ date: '2027-01-01', amount: '21.23' }], lines: [] },
        { id: '1', status: 'APPROVED', lines: [{ lineId: output.id, crafts: [{ name: '整烫', price: '2' }] }] },
      ],
    });
    expect(draft.contractText).toBe('已生效');
    expect(draft.lines[0].crafts).toHaveLength(1);
    draft.contractText = '';
    draft.installments = [];
    draft.lines[0].crafts = [];
    expect(save()).toMatchObject({ body: { contractText: '', installments: [], lines: [{ lineId: output.id, crafts: [] }] } });
  });
  it('金额、备注、调价和审核分别受控，未授权内容不进入草稿', () => {
    api.denied = new Set(['price', 'installmentNote', 'contractText', 'cooperation:process:price', 'cooperation:process:approveAdjustment']);
    expect(rights('process')).toMatchObject({ quantity: true, price: false, review: false, crafts: false, extraFee: false, installments: false });
    const { draft, save } = setupDraft({
      ...data,
      history: [{ id: '1', status: 'APPROVED', contractText: '无权', lines: [], installments: [{ date: '2026-12-30', amount: '9', note: '保密' }] }],
    });
    expect(draft.installments).toEqual([{ date: '2026-12-30' }]);
    expect(draft.contractText).toBe('');
    expect(draft.lines[0].price).toBeUndefined();
    draft.extraFee = '12';
    expect(save()).toHaveProperty('error');
    api.denied.add('adjustmentStatus');
    expect(adjustmentKind('material')).toBeUndefined();
    expect(adjustmentKind('buy')).toBeUndefined();
  });
});

for (const [source, path] of [
  [Form, '../form.vue'],
  [CraftGrid, '../components/craft-grid.vue'],
] as const) {
  const component = source as unknown as Record<string, unknown>;
  if (component.render || !component.ssrRender) continue;
  const filename = fileURLToPath(new URL(path, import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const result = compileTemplate({
    filename,
    id: filename,
    source: descriptor.template!.content,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', result.code)({ ...Vue, vShow: {} });
}
async function mount(book: Adjustments = data, document: DocumentRow = original, kind: 'process' | 'material' = 'material') {
  const app = renderer.createApp(Form, { kind, onReloadList: api.reload });
  app.provide(ssrContextKey, { modules: new Set() });
  app.component(
    'a-table',
    defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () => {
          const rows = attrs.dataSource as object[];
          const columns = attrs.columns as object[];
          return h('table', attrs, [
            ...columns.map((column) => slots.headerCell?.({ column })),
            ...rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column }))),
          ]);
        },
    })
  );
  for (const tag of ['button', 'tag', 'form', 'form-item', 'input', 'space', 'tabs', 'tab-pane', 'textarea', 'select', 'date-picker', 'pagination', 'alert'])
    app.component('a-' + tag, container(tag));
  const root = node('root');
  const form = app.mount(root) as InstanceType<typeof Form>;
  unmount = () => app.unmount();
  api.getRequest.mockResolvedValueOnce({ data: document }).mockResolvedValueOnce({ data: book });
  await form.open(original.id);
  await settle();
  const find = (key: string) => all(root).find((el) => el.props['aria-label'] === key || el.type === key)!.props;
  const button = (label: string) => all(root).find((el) => el.props.onClick && content(el).trim() === label)?.props;
  const header = (field: string) => all(root).find((el) => el.type === 'header' && el.props.field === field)?.props;
  const field = (label: string) =>
    all(root)
      .filter((el) => el.props['aria-label'] === label)
      .map((el) => el.props);
  const table = () => {
    const t = find('table');
    const rows = t.dataSource;
    return {
      rows,
      select: t.rowSelection ?? t['row-selection'],
      row: (index: number) => (t.customRow ?? t['custom-row'])(rows[index], index),
      key: t.rowKey ?? t['row-key'],
    };
  };
  async function switchTab(tab: string) {
    find('tabs')['onUpdate:activeKey'](tab);
    await settle();
  }
  return { root, form, find, header, field, table, button, switchTab };
}
describe('调整与合同面板', () => {
  it('外协整表对照所有产出，未拆价行添加后清除筛选，直接编辑不同产出的工价并按原归属提交', async () => {
    const { root, table, field, header, button, switchTab, find } = await mount(multiBook, multiple, 'process');
    find('调整原因')['onUpdate:value']('改工序');
    await switchTab('crafts');
    expect(field('计价产出行')).toHaveLength(0);
    expect(content(root)).toContain('3 行产出 · 3 项工序');
    expect(content(root)).toContain('未拆价');
    expect(content(root)).toContain('已占用');
    expect(table().rows).toHaveLength(4);
    expect(table().rows[2]).toMatchObject({ line: { lineId: extra.id, crafts: [] } });
    expect(table().select.getCheckboxProps(table().rows[2]).disabled).toBe(true);
    expect(table().select.getCheckboxProps(table().rows[3]).disabled).toBe(true);
    expect(field('工价')).toHaveLength(2);
    expect(button('添加工序')?.disabled).toBe(true);
    header('caption')!.onFilter('夏款');
    await settle();
    expect(table().rows).toHaveLength(1);
    table().row(0).onClick({ detail: 1 });
    await settle();
    expect(content(root)).toContain('新增至');
    await click(root, '添加工序');
    expect(table().rows).toHaveLength(4);
    expect(table().row(2)['aria-current']).toBe(true);
    const key = table().rows[2].key;
    field('工序名称')[2]['onUpdate:value']('整烫');
    field('工价')[2]['onUpdate:value']('0.50000001');
    field('工价')[0]['onUpdate:value']('0');
    await settle();
    expect(table().rows[2].key).toBe(key);
    expect(content(root)).toContain('0.50000001');
    await switchTab('lines');
    await switchTab('crafts');
    expect(field('工价').map((item) => item.value)).toEqual(['0', '2.2', '0.50000001']);
    await click(root, '提交调整');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/cooperation/process/adjustments', {
      id: original.id,
      version: 0,
      reason: '改工序',
      lines: [
        {
          lineId: output.id,
          crafts: [
            { id: '91', name: '车缝', price: '0' },
            { id: '92', name: '包装', price: '2.2' },
          ],
        },
        { lineId: extra.id, crafts: [{ name: '整烫', price: '0.50000001' }] },
      ],
    });
  });
  it('物料调整按小数排序，筛掉勾选取消旧移除，确认时复核可见与占用，仅移除实际选中工序', async () => {
    const { root, table, header, button, switchTab, find } = await mount(multiBook, multiple);
    find('调整原因')['onUpdate:value']('移除工序');
    await switchTab('crafts');
    header('price')!.onSort();
    await settle();
    expect(
      table()
        .rows.map((item: { key: string }) => item.key)
        .filter((key: string) => !key.startsWith('empty-'))
    ).toEqual(['93', '91', '92']);
    table().select.onChange(['93']);
    await settle();
    await click(root, '移除所选');
    expect(api.confirm).not.toHaveBeenCalled();
    table().select.onChange(['92']);
    await settle();
    await click(root, '移除所选');
    const first = api.confirm.mock.calls[0][0];
    header('name')!.onFilter('车缝');
    await settle();
    expect(button('移除所选')?.disabled).toBe(true);
    first.onOk();
    first.afterClose();
    await click(root, '清空筛选');
    expect(table().rows).toHaveLength(4);
    table().select.onChange(['91']);
    await settle();
    await click(root, '移除所选');
    api.confirm.mock.calls[1][0].onOk();
    await settle();
    expect(table().rows).toHaveLength(3);
    await click(root, '提交调整');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([{ lineId: output.id, crafts: [{ id: '92', name: '包装', price: '2.2' }] }]);
  });
  it('新增与校验会清除表头条件并翻至原工序页，未拆价展示不产生变动', async () => {
    const lines = Array.from({ length: PAGE_SIZE + 1 }, (_, index) => ({ ...output, id: 'LINE' + index, styleName: '样款' + index }));
    const { root, table, header, find, switchTab } = await mount(data, { ...original, lines });
    await switchTab('crafts');
    expect(find('panel').dirty).toBe(false);
    expect(table().rows).toHaveLength(PAGE_SIZE);
    find('调整原因')['onUpdate:value']('补工序');
    header('caption')!.onFilter('样款' + PAGE_SIZE);
    await settle();
    table().row(0).onClick({ detail: 1 });
    await settle();
    await click(root, '添加工序');
    expect(find('pagination').current).toBe(2);
    expect(table().rows[0].line.lineId).toBe('LINE' + PAGE_SIZE);
    await switchTab('lines');
    await click(root, '提交调整');
    expect(find('tabs')['active-key']).toBe('crafts');
    expect(find('pagination').current).toBe(2);
    expect(table().row(0)['aria-current']).toBe(true);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('工序名称'));
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('价格不可见时不显示工价、产出单价与可写入口，待审历史全表按原行只读', async () => {
    api.denied.add('price');
    const { root, table, field, header, button, switchTab } = await mount(
      {
        ...multiBook,
        history: [{ ...multiBook.history[0], status: 'PENDING' }],
      },
      multiple
    );
    await switchTab('crafts');
    expect(header('price')).toBeUndefined();
    expect(header('unitPrice')).toBeUndefined();
    expect(table().rows).toHaveLength(3);
    expect(table().select).toBeUndefined();
    expect(field('工序名称')).toHaveLength(0);
    expect(button('添加工序')).toBeUndefined();
    expect(content(root)).toContain('车缝');
    expect(content(root)).toContain('锁边');
    expect(content(root)).not.toContain('2.11');
  });
  it.each(['fees', 'terms'])('%s 筛掉所选不能移除，添加清空原筛选并保留完整草稿', async (tab) => {
    const { root, table, field, header, button, switchTab } = await mount();
    await switchTab(tab);
    const add = tab === 'fees' ? '添加费用' : '添加分期';
    const name = tab === 'fees' ? '费用备注' : '分期备注';
    await click(root, add);
    field(name)[0]['onUpdate:value']('保留');
    await click(root, add);
    field(name)[1]['onUpdate:value']('复核');
    await settle();
    const key = table().key(table().rows[0]);
    table().select.onChange([key]);
    await settle();
    expect(button('移除所选')?.disabled).toBe(false);
    header('note')!.onFilter('复核');
    await settle();
    expect(table().rows).toHaveLength(1);
    expect(button('移除所选')?.disabled).toBe(true);
    table().select.onChange([key]);
    button('移除所选')!.onClick();
    await click(root, add);
    expect(field(name).map((item) => item.value)).toEqual(['保留', '复核', undefined]);
  });
  it('合同附件上传中禁止提交，完成后可在同一申请拆分费用', async () => {
    const { root, find } = await mount();
    find('调整原因')['onUpdate:value']('补合同和费用');
    find('tabs')['onUpdate:activeKey']('files');
    await settle();
    find('files').onPending(true);
    find('files').onChange([{ id: '88', fileName: '合同.pdf' }]);
    await settle();
    const submit = all(root).find((el) => el.props.onClick && content(el).trim() === '提交调整')!;
    expect(submit.props.disabled).toBe(true);
    await submit.props.onClick();
    expect(api.postRequest).not.toHaveBeenCalled();
    find('files').onPending(false);
    find('tabs')['onUpdate:activeKey']('fees');
    await settle();
    await click(root, '添加费用');
    find('费用名称')['onUpdate:value']('运输');
    find('费用金额')['onUpdate:value']('2.5');
    await settle();
    expect(content(root)).toContain('22.5');
    await click(root, '提交调整');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/cooperation/material/adjustments', {
      id: original.id,
      version: 0,
      reason: '补合同和费用',
      lines: [],
      contractFiles: ['88'],
      fees: [{ name: '运输', amount: '2.5' }],
    });
  });
  it('从原单修改数量后拆分工序，在分期页录入付款计划，只提交本次变动', async () => {
    const { root, find } = await mount();
    find('调整原因')['onUpdate:value']('调整数价');
    find('目标数量')['onUpdate:value']('8');
    find('tabs')['onUpdate:activeKey']('crafts');
    await settle();
    await click(root, '添加工序');
    find('工序名称')['onUpdate:value']('锁眼');
    find('工价')['onUpdate:value']('5.5');
    find('tabs')['onUpdate:activeKey']('terms');
    await settle();
    expect(content(root)).toContain('45.23');
    await click(root, '添加分期');
    find('付款日期')['onUpdate:value']('2027-01-05');
    find('分期金额')['onUpdate:value']('45.23');
    await click(root, '提交调整');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/cooperation/material/adjustments', {
      id: original.id,
      version: 0,
      reason: '调整数价',
      lines: [{ lineId: output.id, quantity: '8', crafts: [{ name: '锁眼', price: '5.5' }] }],
      installments: [{ date: '2027-01-05', amount: '45.23' }],
    });
  });
  it('提交结果未知时保留核对提示并刷新列表，禁止自动重发', async () => {
    const { root, form, find } = await mount();
    api.postRequest.mockRejectedValueOnce(new Error('timeout'));
    find('调整原因')['onUpdate:value']('变更数量');
    find('目标数量')['onUpdate:value']('7');
    await settle();
    await click(root, '提交调整');
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(form.visible).toBe(true);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('提交结果'));
    expect(content(root)).not.toContain('提交调整');
    expect(api.reload).toHaveBeenCalledTimes(1);
  });
  it('双击只提交一次，保留合同页签并显示返回主键对应的调整记录', async () => {
    const { root, find, form } = await mount();
    expect(api.getRequest).toHaveBeenCalledWith('/admin/cooperation/material/' + original.id + '/adjustments');
    find('调整原因')['onUpdate:value']('确认合同');
    find('tabs')['onUpdate:activeKey']('contract');
    await settle();
    expect(find('合同正文').value).toBe('');
    await click(root, '带入合同条款');
    const adjustment = { id: '9007199254740993999', status: 'PENDING', reason: '确认合同', contractText: '确认的合同条款', lines: [] };
    api.postRequest.mockResolvedValueOnce({ data: adjustment.id });
    api.getRequest.mockResolvedValueOnce({ data: { ...original, version: 1 } }).mockResolvedValueOnce({ data: {
      ...data, version: 1, history: [{ ...adjustment, id: '99', status: 'REJECTED', contractText: '其他记录' }, adjustment],
    } });
    const submit = all(root).find((el) => el.props.onClick && content(el).trim() === '提交调整')!.props.onClick;
    await Promise.all([submit(), submit()]);
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.postRequest).toHaveBeenCalledWith('/admin/cooperation/material/adjustments', {
      id: original.id,
      version: 0,
      reason: '确认合同',
      contractText: '合同模板',
      lines: [],
    });
    expect(form.visible).toBe(true);
    expect(find('调整记录').value).toBe(adjustment.id);
    expect(find('tabs')['active-key']).toBe('contract');
    expect(content(root)).toContain('确认的合同条款');
    expect(content(root)).not.toContain('其他记录');
    expect(content(root)).not.toContain('提交调整');
    expect(api.reload).toHaveBeenCalledTimes(1);
  });
  it('调整已提交但未查到本次申请时保持提示，不把别的申请切为审核目标', async () => {
    const { root, find, form } = await mount();
    find('调整原因')['onUpdate:value']('变更数量');
    find('目标数量')['onUpdate:value']('7');
    api.postRequest.mockResolvedValueOnce({ data: '99' });
    api.getRequest.mockResolvedValueOnce({ data: { ...original, version: 1 } }).mockResolvedValueOnce({ data: {
      ...data, version: 1, history: [{ id: '98', status: 'PENDING', canApprove: true, lines: [] }],
    } });
    await settle();
    await click(root, '提交调整');
    expect(form.visible).toBe(true);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('调整申请已提交'));
    expect(content(root)).not.toContain('提交调整');
    expect(content(root)).not.toContain('审核通过');
    expect(api.reload).toHaveBeenCalledOnce();
  });
  it('历史差量只读，审批同时校验申请主键、原单主键和版本', async () => {
    const { root } = await mount({
      ...data,
      history: [
        {
          id: '9007199254740993999',
          status: 'PENDING',
          canApprove: true,
          reason: '变更',
          lines: [{ lineId: output.id, quantity: '8', oldQuantity: '10' }],
        },
      ],
    });
    expect(content(root)).not.toContain('提交调整');
    await click(root, '审核通过');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).toHaveBeenCalledWith('/admin/cooperation/material/adjustments/approve', {
      id: original.id,
      version: 0,
      adjustmentId: '9007199254740993999',
    });
  });
  it('没有变更字段查看权可驳回、不能通过，业务错误保留面板', async () => {
    const { root, form } = await mount({ ...data, history: [{ id: '11', status: 'PENDING', canApprove: false, lines: [] }] });
    expect(content(root)).toContain('需有权查看本次变更的全部字段');
    expect(all(root).some((el) => el.type === 'button' && content(el).trim() === '审核通过')).toBe(false);
    api.postRequest.mockRejectedValueOnce({ data: { code: 40001 } });
    await click(root, '驳回');
    await api.confirm.mock.calls[0][0].onOk();
    expect(form.visible).toBe(true);
    expect(api.reload).not.toHaveBeenCalled();
  });
  it('版本不一致时阻止操作并刷新，旧会话不接收响应', async () => {
    const { form } = await mount({ ...data, version: 1 });
    expect(form.visible).toBe(false);
    expect(api.reload).toHaveBeenCalledTimes(1);
    api.current = false;
    api.getRequest.mockResolvedValueOnce({ data: original }).mockResolvedValueOnce({ data });
    await form.open(original.id);
    expect(form.visible).toBe(false);
  });
});
