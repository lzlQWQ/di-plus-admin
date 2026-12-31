import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import Form from '../form.vue';
import PickRows from '../components/pick.vue';
import SuitIssue from '../components/suit-issue.vue';
import BatchIssue from '../components/batch-issue.vue';
import MpsSourcePicker from '/@/components/business/mps/source-picker.vue';
import { routerKey, type Router } from 'vue-router';
import { total, numberIssue, useMpsAccess, checkSelection, changes, colorChoices, measurementPage } from '../access';
import { mpsApi } from '/@/api/business/mps/order/order-api';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  getDownload: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  warning: vi.fn(),
  clearValidate: vi.fn(),

  confirm: vi.fn(),

  denied: new Set<string>(),
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({
  message: { warning: api.warning, success: vi.fn(), info: vi.fn() },
  Modal: { confirm: api.confirm },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (permission: string) => !api.denied.has(permission),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has('write:' + resource + '.' + key),
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: {
      resource: 'mpsOrder',
      schema: {},
      values: { value: {} },
      shown: () => true,
      reset: vi.fn(),
      queue: vi.fn(),
      actionConfig: () => undefined,
      rowFields: {
        value: [
          { field: { code: 'mps_note', anchor: 'rows.lines', name: '配货说明', kind: 'TEXT', active: true }, edit: true, create: true },
          { field: { code: 'mps_private', anchor: 'rows.lines', name: '私有信息', kind: 'TEXT', active: true }, edit: false, create: false },
          { field: { code: 'step_note', anchor: 'rows.steps', name: '工位', kind: 'TEXT', active: true, required: true }, edit: true, create: false },
          { field: { code: 'step_new', anchor: 'rows.steps', name: '机型', kind: 'TEXT', active: true }, edit: false, create: true },
        ],
      },
    },
    ready: { value: true },
    problem: { value: '' },
    dirty: { value: false },
    load: vi.fn(),
    validate: () => true,
    attach: (value: object) => value,
  }),
}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('row-settings') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () => {
        const columns = attrs.columns as object[];
        const rows = (attrs.dataSource ?? attrs['data-source']) as object[];
        return h(
          'table',
          attrs,
          [slots.action?.(), ...rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column })))]
        );
      },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: vi.fn() })] : []),
  }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('field', attrs),
  }),
}));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/print/print-preview.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('section', {}, slots.default?.()),
  }),
}));
vi.mock('@ant-design/icons-vue', () => ({ DownOutlined: () => null, UpOutlined: () => null, ImportOutlined: () => null, PlusOutlined: () => null }));
function renderVue(sfc: unknown, path: string) {
  const component = sfc as Record<string, unknown>;
  if (!component.render && component.ssrRender) {
    const filename = fileURLToPath(new URL(path, import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: filename });
    const rendered = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: filename,
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', rendered.code)({ ...VueRuntime, vShow: {} });
  }
}
renderVue(PickRows, '../components/pick.vue');
renderVue(SuitIssue, '../components/suit-issue.vue');
renderVue(BatchIssue, '../components/batch-issue.vue');
renderVue(MpsSourcePicker, '../../../../../components/business/mps/source-picker.vue');
renderVue(Form, '../form.vue');

const cleanups: (() => void)[] = [];
function mount() {
  const app = renderer.createApp(Form);
  const push = vi.fn();
  app.provide(routerKey, { push } as unknown as Router);
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  app.component(
    'a-form',
    defineComponent({
      setup(_, ctx) {
        ctx.expose({ clearValidate: api.clearValidate });
        return () => h('form', ctx.attrs, ctx.slots.default?.());
      },
    })
  );
  for (const tag of [
    'a-button',
    'a-spin',
    'a-space',
    'a-tag',
    'a-radio',
    'a-radio-button',
    'a-radio-group',
    'a-checkbox',
    'a-alert',
    'a-tabs',
    'a-tab-pane',
    'a-input',
    'a-input-search',
    'a-modal',
    'a-pagination',
    'a-menu-item',
    'a-form-item',
    'a-input-number',
    'a-select',
    'a-select-option',
    'a-date-picker',
    'a-descriptions',
    'a-descriptions-item',
    'a-textarea',
  ]) {
    app.component(
      tag,
      defineComponent({
        setup:
          (_, { attrs, slots }) =>
          () =>
            h(tag, attrs, [slots.default?.(), slots.action?.(), slots.footer?.()]),
      })
    );
  }
  const root = node('root');
  const editor = app.mount(root) as InstanceType<typeof Form>;
  cleanups.push(() => app.unmount());
  const panel = () => all(root).find((el) => el.type === 'panel')!.props;
  return { editor, root, panel, push };
}
beforeEach(() => {
  api.denied.clear();

  vi.clearAllMocks();
});
afterEach(() => {
  cleanups.splice(0).forEach((unmount) => unmount());
});

const id = '9007199254740993123';
const base = '/admin/mps/order';
const line = {
  id: '9007199254740993124',
  productionLineId: '9007199254740993125',
  itemId: '4001',
  itemCode: 'A-01',
  price: '10.2',
  quantity: '2',
  po: '海外',
  available: '3',
  used: '0',
  lineRemark: '已检',
  rowExtensions: { mps_note: ['快件'], mps_private: ['只读'] },
};
const record = {
  id,
  version: 0,
  status: 'DRAFT',
  date: '2026-12-01',
  dueDate: '2999-12-01',
  productionId: '12345',
  productionNo: 'MO1700',
  productionVersion: 7,
  lines: [line],
  steps: [{ id: '7', operationId: '99', price: '1.7', operationName: '锁边' }],
};

describe('已审核制单来源', () => {
  const first = { id, number: 'ZD-01', productionId: record.productionId, productionNo: record.productionNo, lines: [line] };
  const second = { ...first, id: '2', number: 'ZD-02', lines: [{ ...line, id: '5' }] };
  async function picker(mode: 'single' | 'multiple' | 'order', fixedId?: string) {
    const picked = vi.fn();
    const app = renderer.createApp(MpsSourcePicker, {
      mode,
      productionLineId: line.productionLineId,
      onPick: picked,
      fixedOrder: !!fixedId,
      mpsId: fixedId,
    });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const tag of ['a-button', 'a-space', 'a-modal', 'a-alert', 'a-spin', 'a-input-search', 'a-empty']) app.component(tag, container(tag));
    const root = node('root');
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const find = (tag: string) => all(root).find((item) => item.type === tag)!.props;
    return { picked, root, find };
  }
  it('单选行按原生产行查询，双击带回真实主键和制单行', async () => {
    api.getRequest.mockResolvedValueOnce({ data: [first] });
    const { find, picked } = await picker('single');
    expect(api.getRequest).toHaveBeenCalledWith(base + '/executions', expect.objectContaining({ productionLineId: line.productionLineId }));
    const row = find('table')['custom-row'](line);
    row.onDblclick({});
    await settle();
    expect(picked).toHaveBeenCalledWith(first, [line]);
  });
  it('成品检验从制单跳转时仅可选择指定制单，同一订单的其他制单不作为替补', async () => {
    api.getRequest.mockResolvedValueOnce({ data: [second, first] }).mockResolvedValueOnce({ data: [second] });
    const { root } = await picker('single', id);
    expect(content(root)).toContain('ZD-01');
    expect(content(root)).not.toContain('ZD-02');
    const empty = await picker('single', id);
    expect(all(empty.root).some((item) => item.type === 'table')).toBe(false);
  });
  it('选择制单头不同时带入下达数量', async () => {
    api.getRequest.mockResolvedValueOnce({ data: [first] });
    const { picked, root } = await picker('order');
    await click(root, '带入所选');
    expect(picked).toHaveBeenCalledWith(first, []);
  });
  it('切换制单清除旧行，未授权的颜色列不显示', async () => {
    api.denied.add('mpsOrder.color');
    api.getRequest.mockResolvedValueOnce({ data: [first, second] });
    const { find, picked, root } = await picker('multiple');
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'color' }));
    find('table')['row-selection'].onChange([line.id]);
    await settle();
    expect(content(root)).toContain('已选 1 行');
    all(root)
      .find((item) => item.type === 'button' && content(item).includes('ZD-02'))!
      .props.onClick();
    await settle();
    expect(content(root)).toContain('已选 0 行');
    find('table')['row-selection'].onChange(['5']);
    await settle();
    await click(root, '带入所选');
    expect(picked).toHaveBeenCalledWith(second, second.lines);
  });
  it('缺来源数量查看权限不查候选', async () => {
    api.denied.add('productionOrderLine.quantity');
    await picker('single');
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('再次查询后隔离前一请求迟到响应', async () => {
    let resolve!: (value: unknown) => void;
    api.getRequest.mockReturnValueOnce(new Promise((done) => (resolve = done))).mockResolvedValueOnce({ data: [second] });
    const { root, find } = await picker('order');
    find('a-input-search').onSearch();
    await settle();
    resolve({ data: [first] });
    await settle();
    expect(content(root)).toContain(second.number);
    expect(content(root)).not.toContain(first.number);
  });
});

describe('生产订单按子款下达', () => {
  const partId = '9007199254740993127';
  const second = '9007199254740993128';
  const taken = '9007199254740993129';
  const source = { id, orderNo: 'MO1', status: 'APPROVED', version: 0 };
  const part = { partId, setItemCode: '组合一', itemCode: 'A', itemName: '外套', quantity: '10', occupied: false };
  async function open() {
    const reload = vi.fn();
    const app = renderer.createApp(SuitIssue, { source, blocked: false, onReload: reload });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const tag of ['a-modal', 'a-button', 'a-space', 'a-spin', 'a-radio-group', 'a-radio', 'a-checkbox', 'a-alert', 'a-tag']) {
      app.component(tag, container(tag));
    }
    const root = node('root');
    app.mount(root);
    cleanups.push(() => app.unmount());
    api.getRequest.mockResolvedValueOnce({
      data: [part, { ...part, partId: second, setItemCode: '组合二' }, { ...part, partId: taken, occupied: true }],
    });
    await click(root, '按子款下达');
    const item = (type: string) => all(root).find((n) => n.type === type)?.props;
    item('table')!.onLocalRows(item('table')!['data-source']);
    await settle();
    return { root, item, reload };
  }
  it('按组成主键选择并去除已占用和越权行，长整型不丢精度，自动审核需手动确认', async () => {
    const { root, item, reload } = await open();
    expect(api.getRequest).toHaveBeenCalledWith(base + '/suit/candidates', { productionId: id });
    const selection = item('table')!['row-selection'];
    expect(selection.selectedRowKeys).toEqual([]);
    const generate = all(root).find((n) => content(n) === '生成草稿' && n.props.onClick)!.props;
    expect(generate.disabled).toBe(true);
    await generate.onClick();
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(selection.getCheckboxProps({ occupied: true }).disabled).toBe(true);
    await click(root, '全选可下达（2）');
    expect(item('table')!['row-selection'].selectedRowKeys).toEqual([partId, second]);
    expect(content(root)).toContain('下达 20 件，生成 2 张制单');
    item('table')!.onLocalRows([{ ...part, partId: second }]);
    await settle();
    expect(item('table')!['row-selection'].selectedRowKeys).toEqual([second]);
    expect(content(root)).toContain('下达 10 件，生成 1 张制单');
    selection.onChange([partId, second, second, taken, '404']);
    item('a-radio-group')!['onUpdate:value'](3);
    item('a-checkbox')!['onUpdate:checked'](true);
    await settle();
    api.postRequest.mockResolvedValueOnce({ data: ['321'] });
    const submit = all(root).find((n) => content(n) === '生成并审核' && n.props.onClick)!.props.onClick;
    await Promise.all([submit(), submit()]);
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.postRequest).toHaveBeenCalledWith(base + '/suit', {
      productionId: id, productionVersion: 0, partIds: [second], billGenType: 3, autoApprove: true,
    });
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('无审核权限只能生成草稿，结果未明刷新并禁止重放', async () => {
    api.denied.add('mps:order:approve');
    const { root, item, reload } = await open();
    expect(item('a-checkbox')).toBeUndefined();
    api.postRequest.mockRejectedValueOnce(new Error('timeout'));
    await click(root, '全选可下达（2）');
    await click(root, '生成草稿');
    expect(api.postRequest).toHaveBeenCalledWith(base + '/suit', {
      productionId: id, productionVersion: 0, partIds: [partId, second], billGenType: 1, autoApprove: false,
    });
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('核对下达结果'));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(item('a-modal')).toBeUndefined();
  });
  it('提交时重新核验转单、来源、套装组成、配码和新增权限', async () => {
    const rights = useMpsAccess();
    const { root } = await open();
    await click(root, '全选可下达（2）');
    for (const key of ['mps:order:suit', 'order:productionorder:transfer', 'productionOrderLine.quantity', 'productItem.parts', 'productItem.mappings',
      'productSku.disabledFlag', 'mpsOrder.itemName', 'mpsOrder.color', 'productionOrder.brandId', 'productionOrder.deliveryDate',
      'productionOrderLine.colorCode', 'write:mpsOrderCreate.quantity']) {
      api.denied.add(key);
      expect(rights.splitSuit()).toBe(false);
      await click(root, '生成草稿');
      api.denied.clear();
    }
    expect(api.postRequest).not.toHaveBeenCalled();
    api.denied.add('mps:order:autoGenerate');
    expect(rights.splitSuit()).toBe(true);
    api.denied.add('mps:order:suit');
    expect(rights.transfer()).toBe(true);
    expect(rights.splitSuit()).toBe(false);
  });
  it('已拆制单禁止改量、改来源或移除明细，允许修改明细备注及动态列', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, splitItemId: line.itemId } });
    await editor.showModal(id);
    await settle();
    expect(content(root)).toContain('生产行和本次下达数量已锁定');
    expect(content(root)).not.toContain('带入生产行');
    expect(content(root)).not.toContain('移除明细');
    const row = panel().draft.lines[0];
    row.lineRemark = '套装';
    row.productionLineId = second;
    row.quantity = '99';
    row.rowExtensions.mps_note = ['补发'];
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(base, {
      id, version: 0, productionVersion: 7, lines: [{ id: line.id, lineRemark: '套装', rowExtensions: { mps_note: ['补发'] } }],
    }, undefined);
  });
});

describe('生产订单按色下达', () => {
  const source = { id, orderNo: 'MO1', status: 'APPROVED', version: 3 };
  const first = { ...line, color: '藏青', colorCode: 'NV', orderQuantity: '3' };
  const lines = [
    first,
    { ...first, productionLineId: '9007199254740993130', orderQuantity: '5.00' },
    { ...first, productionLineId: '9007199254740993131', colorCode: 'NV2' },
    { ...first, productionLineId: '9007199254740993132', colorCode: 'NV3', used: '1' },
  ];
  async function open(data = { ...source, lines }) {
    const app = renderer.createApp(BatchIssue, { sources: [source], blocked: false });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const tag of ['a-modal', 'a-button', 'a-space', 'a-spin', 'a-radio-group', 'a-radio', 'a-checkbox', 'a-alert', 'a-tag']) app.component(tag, container(tag));
    const root = node('root');
    app.mount(root);
    cleanups.push(() => app.unmount());
    await click(root, '批量 / 按色下达');
    api.getRequest.mockResolvedValueOnce({ data });
    const checkbox = (text: string) => all(root).find((n) => n.type === 'a-checkbox' && content(n) === text)!.props;
    const table = () => all(root).find((n) => n.type === 'table')?.props;
    const submit = () => all(root).find((n) => n.type === 'a-button' && content(n).startsWith('生成'))!.props;
    const mode = (byColor: boolean) => all(root).find((n) => n.type === 'a-radio-group')!.props['onUpdate:value'](byColor);
    expect(submit().disabled).toBe(true);
    await submit().onClick();
    expect(api.postRequest).not.toHaveBeenCalled();
    mode(true);
    await settle();
    if (table()) table()!.onLocalRows(table()!['data-source']);
    await settle();
    return { root, table, checkbox, submit, mode };
  }
  it('同名异码单独选，保留整组跨尺码主键，只提交可见未占用项', async () => {
    const { root, table, checkbox, submit } = await open();
    expect(api.getRequest).toHaveBeenCalledWith(base + '/sources/' + id, { excludeId: undefined });
    const rows = table()!['data-source'];
    expect(rows).toHaveLength(3);
    expect(table()!['row-selection'].selectedRowKeys).toEqual([]);
    expect(table()!['row-selection'].getCheckboxProps(rows[2]).disabled).toBe(true);
    expect(submit().disabled).toBe(true);
    await submit().onClick();
    expect(api.postRequest).not.toHaveBeenCalled();
    await click(root, '全选可下达（2）');
    expect(content(root)).toContain('3 行配码，下达数量 11，生成 2 张制单');
    await click(root, '清空选择');
    expect(submit().disabled).toBe(true);
    table()!.onLocalRows([rows[0], rows[2]]);
    table()!['row-selection'].onChange([rows[0].key, rows[1].key, rows[2].key, rows[0].key]);
    checkbox('生成后立即审核')['onUpdate:checked'](true);
    await settle();
    expect(content(root)).toContain('2 行配码，下达数量 8，生成 1 张制单');
    api.postRequest.mockResolvedValueOnce({ data: ['123'] });
    await Promise.all([submit().onClick(), submit().onClick()]);
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.postRequest).toHaveBeenCalledWith(base + '/batches', {
      orders: [{ id, version: 3 }], byColor: true, autoApprove: true, lineIds: [first.productionLineId, lines[1].productionLineId],
    });
  });
  it('切换分单方式不沿用勾选和审核决定，超上限不得下达', async () => {
    const { root, table, checkbox, submit, mode } = await open({
      ...source, lines: Array.from({ length: 501 }, (_, index) => ({ ...first, productionLineId: 'long-id-' + index })),
    });
    await click(root, '全选可下达（1）');
    expect(submit().disabled).toBe(true);
    expect(content(root)).toContain('500 行配码');
    checkbox('生成后立即审核')['onUpdate:checked'](true);
    mode(false);
    await settle();
    expect(checkbox('生成后立即审核').checked).toBe(false);
    expect(submit().disabled).toBe(false);
    mode(true);
    await settle();
    table()!.onLocalRows(table()!['data-source']);
    await settle();
    expect(table()!['row-selection'].selectedRowKeys).toEqual([]);
    expect(submit().disabled).toBe(true);
  });
  it('来源版本变化不得生成', async () => {
    const { table, submit } = await open({ ...source, version: 4, lines });
    expect(table()).toBeUndefined();
    expect(submit().disabled).toBe(true);
    await submit().onClick();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('勾选后撤销按色、色号或审核权均不得提交', async () => {
    const { root, checkbox, submit } = await open();
    await click(root, '全选可下达（2）');
    checkbox('生成后立即审核')['onUpdate:checked'](true);
    await settle();
    expect(submit().disabled).toBe(false);
    for (const key of ['mps:order:color', 'productionOrderLine.colorCode', 'mps:order:approve']) {
      api.denied.add(key);
      await submit().onClick();
      api.denied.clear();
    }
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('主动选择整款时只传选中的订单和版本，不带回颜色行或之前的审核决定', async () => {
    const { root, checkbox, submit, mode } = await open();
    await click(root, '全选可下达（2）');
    checkbox('生成后立即审核')['onUpdate:checked'](true);
    mode(false);
    await settle();
    api.postRequest.mockResolvedValueOnce({ data: ['123'] });
    await submit().onClick();
    expect(api.postRequest).toHaveBeenCalledWith(base + '/batches', {
      orders: [{ id, version: 3 }], byColor: false, autoApprove: false, lineIds: undefined,
    });
  });
});

describe('生产制单', () => {
  it('专项尺寸只使用授权预览当前页，保持筛选排序并拒绝缺行或无权数据', () => {
    const section = { title: '尺寸表', columns: ['部位'], rows: [['领围'], ['肩宽'], ['胸围']] };
    const data = { title: '生产制单', documents: [{ fields: [], sections: [section, { ...section, title: '工序' }] }] };
    expect(measurementPage(data, 3, [2, 0])?.documents[0].sections).toEqual([{ ...section, rows: [['胸围'], ['领围']] }]);
    for (const page of [[], [3], [1, 1], [-1]]) expect(measurementPage(data, 3, page)).toBeUndefined();
    expect(measurementPage(data, 2, [0])).toBeUndefined();
    section.title = '工序';
    expect(measurementPage(data, 3, [0])).toBeUndefined();
  });
  it('独立制单需要双向转单、审核、新增、外部单号与客户授权，和整单导入独立', () => {
    const rights = useMpsAccess();
    expect(rights.reverseOrder()).toBe(true);
    for (const key of ['mps:order:reverseOrder', 'mps:order:approve', 'order:productionorder:approve', 'order:productionorder:transfer',
      'write:productionOrderCreate.externalNo', 'customer.status', 'productionOrder.partyId', 'write:productionOrderLineCreate.quantity',
      'productItem.name', 'mpsOrder.available', 'mpsOrder.productionLineId', 'productionOrderLine.quantity',
      'write:mpsOrderCreate.productionId', 'write:productionOrderCreate.deliveryDate']) {
      api.denied.add(key);
      expect(rights.reverseOrder()).toBe(false);
      api.denied.clear();
    }
    api.denied.add('productionOrderLine.itemName');
    expect(rights.reverseOrder()).toBe(true);
    api.denied.add('productionOrderLine.itemCode');
    expect(rights.reverseOrder()).toBe(false);
    api.denied.delete('productionOrderLine.itemName');
    expect(rights.reverseOrder()).toBe(true);
    api.denied.clear();
    api.denied.add('mps:order:importDocument');
    expect(rights.importDocument()).toBe(false);
    expect(rights.reverseOrder()).toBe(true);
  });
  it('按来源行区分同款 PO，不能重复下达同一行、混款或选择零余量', () => {
    const another = { ...line, productionLineId: '2' };
    expect(checkSelection([line], [another])).toBeUndefined();
    expect(checkSelection([line], [line])).toContain('重复');
    expect(checkSelection([line], [{ ...another, itemId: '4' }])).toContain('一个款号');
    expect(checkSelection([], [{ ...another, available: '0.00000000' }])).toContain('余量');
  });
  it('保留完整精度，禁负数、零下达、超额和超出位数，允许零工价', () => {
    expect(total([{ quantity: '999999999999' }, { quantity: '1' }])).toBe('1000000000000');
    expect(numberIssue('999999999999', '999999999998.99999999')).toContain('超过');
    expect(numberIssue('1.5')).toContain('正整数');
    expect(numberIssue('0.00000001', undefined, true)).toBeUndefined();
    for (const value of ['', '0.00000000', '-1', '1.000000001', '1000000000000']) expect(numberIssue(value)).toBeTruthy();
    expect(numberIssue('0', undefined, true)).toBeUndefined();
    expect(changes({ quantity: '20.0', lineRemark: '' }, { quantity: '20', lineRemark: 'A' }, ['quantity', 'lineRemark'])).toEqual({
      lineRemark: '',
    });
  });
  it('新增、修改、来源、操作及工序字段权限分开', () => {
    const rights = useMpsAccess();
    expect(rights.allowed(record, 'approve')).toBe(true);
    expect(rights.allowed(record, 'unapprove')).toBe(false);
    expect(rights.write('totalQuantity', false)).toBe(false);
    expect(rights.write('number', true)).toBe(false);
    api.denied.add('write:mpsOrderCreate.price');
    expect(rights.write('price', true)).toBe(false);
    expect(rights.write('price', false)).toBe(true);
    api.denied.add('processOperation.price');
    expect(rights.write('price', false)).toBe(false);
    api.denied.add('mps:order:approve');
    expect(rights.allowed(record, 'approve')).toBe(false);
    api.denied.add('order:productionorder:transfer');
    expect(rights.transfer()).toBe(false);
    api.denied.add('productionOrder.lines');
    expect(rights.view('quantity')).toBe(false);
    expect(rights.view('totalQuantity')).toBe(false);
  });
  it('生产订单转单自动打开来源行，按可下达量带入，按实际下达量提交', async () => {
    const { editor, root, panel } = mount();
    const sourceLine = { productionLineId: line.productionLineId, itemCode: 'K', itemId: '1', available: '12.00000000' };
    api.getRequest.mockResolvedValueOnce({ data: { id: '123', orderNo: 'MO1', version: 7, deliveryDate: '2999-01-01', lines: [sourceLine] } });
    await editor.showModal(undefined, '123');
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith(base + '/sources/123', { excludeId: undefined });
    const picker = all(root)
      .filter((t) => t.type === 'table')
      .at(-1)!;
    picker.props['row-selection'].onChange([sourceLine.productionLineId]);
    await settle();
    await click(root, '带入所选');
    await settle();
    expect(panel().draft.lines[0].quantity).toBe('12');
    panel().draft.lines[0].quantity = '3';
    const created = { ...record, version: 4, number: 'ZD-11', productionId: '123', lines: [{ ...line, quantity: '3' }], steps: [] };
    api.postRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: created });
    await settle();
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      base,
      {
        productionId: '123',
        productionVersion: 7,
        date: expect.any(String),
        dueDate: '2999-01-01',
        lines: [{ productionLineId: line.productionLineId, quantity: '3' }],
      },
      undefined
    );
    expect(panel().open).toBe(true);
    expect(panel().draft).toMatchObject({ id, number: 'ZD-11', version: 4, lines: [{ id: line.id }] });
    expect(panel().dirty).toBe(false);
    panel().draft.lines[0].lineRemark = '再次编辑';
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: { ...created, version: 5, status: 'APPROVED' } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.putRequest).toHaveBeenCalledWith(base,
      { id, version: 4, productionVersion: 7, lines: [{ id: line.id, lineRemark: '再次编辑' }] }, undefined
    );
    expect(panel().open).toBe(true);
    expect(content(root)).not.toContain('保存草稿');
  });
  it('编辑只提交变更列和版本，不提交只读款号、越权字段、未变化工序和只读动态列', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record });
    api.denied.add('write:mpsOrder.quantity');
    await editor.showModal(id);
    await settle();
    const row = panel().draft.lines[0];
    row.lineRemark = '';
    row.quantity = '6';
    row.rowExtensions.mps_note = ['急'];
    row.rowExtensions.mps_private = ['越权'];
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      base,
      { id, version: 0, productionVersion: 7, lines: [{ id: line.id, lineRemark: '', rowExtensions: { mps_note: ['急'] } }] },
      undefined
    );
  });
  it.each([1, 2, -1, 2.5, Number.NaN])('回读版本 %s 不可用时保留已保存状态，重试只读同一单', async (version) => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, version: 2 } });
    await editor.showModal(id);
    panel().draft.lines[0].lineRemark = '补发';
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: { ...record, version } });
    await click(root, '保存草稿');
    expect(all(root).find((item) => item.type === 'a-alert')?.props.message).toContain('已保存');
    expect(content(root)).not.toContain('保存草稿');
    expect(panel().open).toBe(true);
    api.getRequest.mockResolvedValueOnce({ data: { ...record, version: 3, lines: [{ ...line, lineRemark: '补发' }] } });
    await click(root, '重试读取');
    expect(api.getRequest).toHaveBeenLastCalledWith(base + '/' + id);
    expect(panel().draft).toMatchObject({ id, version: 3 });
    expect(panel().dirty).toBe(false);
    expect(content(root)).not.toContain('重试读取');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).toHaveBeenCalledOnce();
  });
  it('保存返回另一单号时绝不换单或提供错误的重试入口', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record });
    await editor.showModal(id);
    panel().draft.lines[0].lineRemark = '补发';
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: '77' });
    const times = api.getRequest.mock.calls.length;
    await click(root, '保存草稿');
    expect(api.getRequest).toHaveBeenCalledTimes(times);
    expect(api.putRequest).toHaveBeenCalledOnce();
    expect(content(root)).not.toContain('保存草稿');
    expect(content(root)).not.toContain('重试读取');
  });
  it('草稿超量不提交，明确指出第几行', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record });
    await editor.showModal(id);
    panel().draft.lines[0].quantity = '3.00000001';
    await settle();
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('第 1 行'));
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('开裁许可只读，只有已审、公司开启且制单正整件数才可允许开裁，取消另验专权', () => {
    const access = useMpsAccess();
    const order = { ...record, status: 'APPROVED', totalQuantity: '1000000000000.0', cutAllowanceRequired: true, cutAllowedFlag: false };
    expect(access.write('cutAllowedFlag', true)).toBe(false);
    expect(access.write('cutAllowedFlag', false)).toBe(false);
    expect(access.allowed(order, 'allowCut')).toBe(true);
    expect(access.allowed(order, 'cancelCut')).toBe(false);
    for (const status of ['CLOSED', 'DRAFT', 'VOID']) expect(access.allowed({ ...order, status }, 'allowCut')).toBe(false);
    for (const totalQuantity of [undefined, '', '0', '-2', '1.25', 'NaN']) {
      expect(access.allowed({ ...order, totalQuantity }, 'allowCut')).toBe(false);
    }
    for (const cutAllowanceRequired of [false, undefined]) {
      expect(access.allowed({ ...order, cutAllowanceRequired }, 'allowCut')).toBe(false);
    }
    expect(access.allowed({ ...order, cutAllowedFlag: undefined }, 'allowCut')).toBe(false);
    const permitted = { ...order, cutAllowedFlag: true, cutAllowanceRequired: false };
    expect(access.allowed(permitted, 'cancelCut')).toBe(true);
    expect(access.allowed(permitted, 'unapprove')).toBe(false);
    for (const key of ['mps:order:allowCut', 'mpsOrder.totalQuantity', 'productionOrderLine.quantity']) {
      api.denied.add(key);
      expect(access.allowed(order, 'allowCut')).toBe(false);
      expect(access.allowed(permitted, 'cancelCut')).toBe(true);
      api.denied.clear();
    }
    api.denied.add('mps:order:cancelCut');
    expect(access.allowed(order, 'allowCut')).toBe(true);
    expect(access.allowed(permitted, 'cancelCut')).toBe(false);
    api.denied.clear();
    for (const key of ['mpsOrder.cutAllowedFlag', 'mpsOrder.status', 'mpsOrder.productionId', 'product:item:query']) {
      api.denied.add(key);
      expect(access.allowed(order, 'allowCut')).toBe(false);
      expect(access.allowed(permitted, 'cancelCut')).toBe(false);
      api.denied.clear();
    }
  });
  it('允许开裁与取消按原单最新版本操作，重复确认只写一次，重读失败只重试读取', async () => {
    const { editor, root, panel } = mount();
    const approved = { ...record, status: 'APPROVED', totalQuantity: '2', cutAllowanceRequired: true, cutAllowedFlag: false };
    const allowed = { ...approved, version: 1, cutAllowedFlag: true };
    api.confirm.mockReturnValue({ destroy: vi.fn() });
    api.getRequest.mockResolvedValueOnce({ data: approved }).mockRejectedValueOnce(new Error('稍后读取'))
      .mockResolvedValueOnce({ data: allowed }).mockResolvedValueOnce({ data: { ...approved, version: 2 } });
    api.postRequest.mockResolvedValue({ data: id });
    await editor.showModal(id);
    await settle();
    await click(root, '允许开裁');
    const first = api.confirm.mock.calls[0][0];
    await Promise.all([first.onOk(), first.onOk()]);
    first.afterClose();
    await settle();
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.postRequest).toHaveBeenCalledWith(base + '/transitions/allowCut', { id, version: 0 });
    expect(editor.visible).toBe(true);
    await click(root, '重试读取');
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(panel().draft).toMatchObject({ version: 1, cutAllowedFlag: true });
    expect(content(root)).not.toContain('反审核');
    await click(root, '取消开裁');
    const second = api.confirm.mock.calls[1][0];
    await second.onOk();
    second.afterClose();
    await settle();
    expect(api.postRequest).toHaveBeenLastCalledWith(base + '/transitions/cancelCut', { id, version: 1 });
    expect(panel().draft).toMatchObject({ version: 2, cutAllowedFlag: false });
    expect(content(root)).toContain('反审核');
    expect(editor.visible).toBe(true);
  });
  it('确认框打开后撤回开裁查看权，不得继续发送动作', async () => {
    const { editor, root } = mount();
    api.confirm.mockReturnValue({ destroy: vi.fn() });
    api.getRequest.mockResolvedValueOnce({ data: {
      ...record, status: 'APPROVED', totalQuantity: '2', cutAllowanceRequired: true, cutAllowedFlag: false,
    } });
    await editor.showModal(id);
    await settle();
    await click(root, '允许开裁');
    api.denied.add('mpsOrder.cutAllowedFlag');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('已审核制单未返回开裁许可时保留原有反审核，无权不显示按钮', async () => {
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED' } });
    await editor.showModal(id);
    await settle();
    expect(content(root)).toContain('反审核');
    expect(content(root)).not.toContain('保存草稿');
    expect(content(root)).not.toContain('作废');
  });
  it('缺少转单权不读取生产来源', async () => {
    const { editor } = mount();
    api.denied.add('mps:order:transfer');
    await editor.showModal(undefined, id);
    expect(editor.visible).toBe(false);
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('浏览生产订单与下拉共用实时来源复核、交期和可下达量，带入行后锁定来源', async () => {
    const { editor, root, panel } = mount();
    await editor.showModal();
    await settle();
    const browse = () => all(root).find(node => node.props['aria-label'] === '浏览生产订单')!;
    const source = { id, orderNo: 'MO-001', version: 3, deliveryDate: '2999-01-01' };
    api.getRequest.mockResolvedValueOnce({ data: [source] }).mockResolvedValueOnce({ data: [source] }).mockResolvedValueOnce({ data: {
      ...source,
      lines: [{ productionLineId: line.productionLineId, itemCode: 'K', itemId: '1', available: '12.00000000' }],
    } });
    browse().props.onClick({ stopPropagation: vi.fn() });
    await settle();
    const table = all(root).find(node => node.type === 'table' && node.props['custom-row'] && node.props['data-source']?.[0]?.id === id)!;
    table.props['custom-row'](table.props['data-source'][0]).onDblclick({ target: {} });
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith(base + '/options', { keyword: undefined, id: undefined });
    expect(api.getRequest).toHaveBeenCalledWith(base + '/options', { keyword: undefined, id });
    expect(api.getRequest).toHaveBeenCalledWith(base + '/sources/' + id, { excludeId: undefined });
    expect(panel().draft).toMatchObject({ productionId: id, productionVersion: 3, dueDate: '2999-01-01' });
    const picker = all(root).filter(el => el.type === 'table').at(-1)!;
    picker.props['row-selection'].onChange([line.productionLineId]);
    await settle();
    await click(root, '带入所选');
    await settle();
    expect(panel().draft.lines[0].quantity).toBe('12');
    expect(browse().props.disabled).toBe(true);
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('浏览复核通过后明细版本再变，不能带入新版本或交期', async () => {
    const { editor, root, panel } = mount();
    await editor.showModal();
    await settle();
    const source = { id, orderNo: 'MO-001', version: 3, deliveryDate: '2999-01-01' };
    api.getRequest.mockResolvedValueOnce({ data: [source] }).mockResolvedValueOnce({ data: [source] })
      .mockResolvedValueOnce({ data: { ...source, version: 4, deliveryDate: '2999-01-02' } });
    all(root).find(node => node.props['aria-label'] === '浏览生产订单')!.props.onClick({ stopPropagation: vi.fn() });
    await settle();
    const table = all(root).find(node => node.type === 'table' && node.props['custom-row'] && node.props['data-source']?.[0]?.id === id)!;
    table.props['custom-row'](table.props['data-source'][0]).onDblclick({ target: {} });
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith(base + '/sources/' + id, { excludeId: undefined });
    expect(panel().draft.productionId).toBeUndefined();
    expect(panel().draft.productionVersion).toBeUndefined();
    expect(panel().draft.dueDate).toBeUndefined();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('从下拉选择生产订单时先同步主键，再预览明细并清理对应字段校验', async () => {
    const { editor, root, panel } = mount();
    await editor.showModal();
    await settle();
    const field = all(root).find((el) => el.type === 'field')!.props;
    field['onUpdate:value'](id);
    await settle();
    expect(panel().draft.productionId).toBe(id);
    api.getRequest.mockResolvedValueOnce({ data: { id, version: 3, orderNo: 'MO-001', deliveryDate: '2999-01-01', lines: [line] } });
    await field.onOptionChange(id);
    await settle();
    expect(api.clearValidate).toHaveBeenCalledWith(['productionId', 'dueDate']);
    expect(panel().draft.productionVersion).toBe(3);
    expect(panel().draft.productionId).toBe(id);
  });
  it('预览失败时回滚来源，不能保留新选项和旧版本的混合单头', async () => {
    const { editor, root, panel } = mount();
    await editor.showModal();
    await settle();
    const field = all(root).find((el) => el.type === 'field')!.props;
    field['onUpdate:value'](id);
    api.getRequest.mockRejectedValueOnce(new Error('已撤审'));
    await field.onOptionChange(id);
    await settle();
    expect(panel().draft.productionId).toBeUndefined();
    expect(panel().draft.productionVersion).toBeUndefined();
  });
  it('已审制单仅向授权的领料通知传递制单与生产单主键', async () => {
    api.denied.add('notice:accessory:add');
    const { editor, root, push } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED' } });
    await editor.showModal(id);
    await settle();
    expect(content(root)).not.toContain('辅料领料通知');
    await click(root, '面料领料通知');
    expect(push).toHaveBeenCalledWith({ path: '/business/notice/fabric/list', query: { mps: id, production: record.productionId } });
  });
  it('已审制单分别携原生产订单和制单主键进入进度与成本', async () => {
    const { editor, root, push } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, number: 'ZD-01', status: 'APPROVED' } });
    await editor.showModal(id);
    await settle();
    await click(root, '订单进度');
    expect(push).toHaveBeenCalledWith({ path: '/business/track/list', query: { orderId: record.productionId } });
    await click(root, '制单成本');
    expect(push).toHaveBeenCalledWith({ path: '/business/cost/list', query: { mpsId: id } });
  });
  it('结案与撤销结案独立授权，结案后保留成本查询并阻止新增检验', async () => {
    const approved = { ...record, status: 'APPROVED' };
    const closed = { ...record, status: 'CLOSED' };
    expect(useMpsAccess().allowed(approved, 'close')).toBe(true);
    expect(useMpsAccess().allowed(closed, 'close')).toBe(false);
    expect(useMpsAccess().allowed(closed, 'reopen')).toBe(true);
    api.denied.add('mps:order:close');
    expect(useMpsAccess().allowed(approved, 'close')).toBe(false);
    expect(useMpsAccess().allowed(closed, 'reopen')).toBe(true);
    const { editor, root, push } = mount();
    api.getRequest.mockResolvedValueOnce({ data: closed });
    await editor.showModal(id);
    await settle();
    expect(content(root)).toContain('撤销结案');
    const inspect = all(root).find((el) => el.props.onClick && content(el).trim() === '新增成品检验')!;
    expect(inspect.props.disabled).toBe(true);
    await inspect.props.onClick();
    expect(push).not.toHaveBeenCalled();
    await click(root, '制单成本');
    expect(push).toHaveBeenCalledWith({ path: '/business/cost/list', query: { mpsId: id } });
  });
  it('已审制单可转成品检验或仅查看相关记录', async () => {
    const { editor, root, push } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED' } });
    await editor.showModal(id);
    await settle();
    const path = '/business/quality/finished/list';
    const query = { mpsId: id, productionId: record.productionId };
    await click(root, '新增成品检验');
    expect(push).toHaveBeenCalledWith({ path, query: { ...query, create: '1' } });
    await click(root, '成品检验记录');
    expect(push).toHaveBeenLastCalledWith({ path, query });
  });
  it('无实检件数新增权时仍可查看本制单的成品检验记录', async () => {
    api.denied.add('write:finishedInspectionCreate.inspectionQty');
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED' } });
    await editor.showModal(id);
    await settle();
    expect(content(root)).not.toContain('新增成品检验');
    expect(content(root)).toContain('成品检验记录');
  });
  it('来源授权不会隐含开通订单进度或成本', async () => {
    api.denied.add('order:track:query');
    api.denied.add('mpsCost.number');
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, number: 'ZD-01', status: 'APPROVED' } });
    await editor.showModal(id);
    await settle();
    expect(content(root)).not.toMatch(/订单进度|制单成本/);
  });
  it('来源用量不可见时隐藏通知入口', async () => {
    api.denied.add('productionOrderBom.quantity');
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED' } });
    await editor.showModal(id);
    await settle();
    expect(content(root)).not.toContain('领料通知');
  });
  it('校验待调整、来源行余量、工序审核状态与 BOM 关联授权', () => {
    for (const key of [
      'productionOrder.adjustmentStatus',
      'mpsOrder.available',
      'mpsOrder.used',
      'mpsOrder.orderQuantity',
      'productionOrderLine.quantity',
      'mpsOrder.status',
      'mpsOrder.productionLineId',
    ]) {
      api.denied.add(key);
      expect(useMpsAccess().transfer()).toBe(false);
      api.denied.delete(key);
    }
    api.denied.add('processOperation.checkState');
    expect(useMpsAccess().view('steps')).toBe(false);
    api.denied.add('productionOrderBom.quantity');
    expect(useMpsAccess().snapshotView('materials', 'requiredQty')).toBe(false);
  });
  it('工序动态列随主键重排，区分新增修改，拒绝跨页签字段', async () => {
    const { editor, root, panel } = mount();
    const existing = { ...record.steps[0], rowExtensions: { step_note: ['机位一'], step_new: ['旧机型'] } };
    api.getRequest.mockResolvedValueOnce({ data: { ...record, steps: [existing, { ...existing, id: '8' }] } });
    await editor.showModal(id);
    await settle();
    const find = (type: string) => all(root).find((n) => n.type === type)!.props;
    expect(find('row-settings').group).toBe('lines');
    find('a-tabs').onChange('steps');
    await settle();
    expect(find('row-settings').group).toBe('steps');
    const fields = find('table').columns.map((col: { dataIndex: string }) => col.dataIndex);
    expect(fields).toContain('step_note');
    expect(fields).not.toContain('mps_note');
    const steps = panel().draft.steps;
    steps.reverse();
    steps[0].rowExtensions = { step_note: ['机位二'], step_new: ['越权'], mps_note: ['跨页签'] };
    steps.push({ operationId: '99', rowExtensions: { step_new: ['新机型'], step_note: ['越权'] } });
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(base, {
      id, version: 0, productionVersion: 7,
      steps: [{ id: '8', rowExtensions: { step_note: ['机位二'] } }, { id: '7' }, { operationId: '99', rowExtensions: { step_new: ['新机型'] } }],
    }, undefined);
  });
  it('单独清空工序必填动态列时定位工序行并停止保存', async () => {
    const { editor, root, panel } = mount();
    const step = { ...record.steps[0], rowExtensions: { step_note: ['机位一'] } };
    api.getRequest.mockResolvedValueOnce({ data: { ...record, steps: [step] } });
    await editor.showModal(id);
    panel().draft.steps[0].rowExtensions.step_note = [];
    await settle();
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('制单工序第 1 行 请填写「工位」'));
    expect(all(root).find((n) => n.type === 'row-settings')!.props.group).toBe('steps');
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('选已审工序只提交工序主键；没有工价写权时不回传档案工价', async () => {
    const { editor, root } = mount();
    api.getRequest
      .mockResolvedValueOnce({ data: record })
      .mockResolvedValueOnce({ data: [{ id: '332', operationId: '332', operationName: '锁眼', price: '3.2' }] });
    api.denied.add('write:mpsOrder.price');
    await editor.showModal(id);
    await settle();
    all(root)
      .find((el) => el.type === 'a-tabs')!
      .props.onChange('steps');
    await settle();
    await click(root, '添加工序');
    expect(api.getRequest).toHaveBeenLastCalledWith(base + '/operations', { keyword: undefined });
    const picker = all(root)
      .filter((el) => el.type === 'table')
      .at(-1)!;
    picker.props['row-selection'].onChange(['332']);
    await settle();
    await click(root, '带入所选');
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      base,
      { id, version: 0, productionVersion: 7, steps: [{ id: '7' }, { operationId: '332' }] },
      undefined
    );
  });
  it('导出沿用查询参数，状态操作只传主键和版本', async () => {
    await mpsApi.exportExcel({ status: 'DRAFT', keyword: 'ZD', extensionFilter: '{}', pageNum: 1, pageSize: 20 });
    expect(api.getDownload).toHaveBeenCalledWith(base + '/exports', {
      status: 'DRAFT',
      keyword: 'ZD',
      extensionFilter: '{}',
      pageNum: 1,
      pageSize: 20,
    });
    await mpsApi.transition('unapprove', record);
    expect(api.postRequest).toHaveBeenCalledWith(base + '/transitions/unapprove', { id, version: 0 });
  });
});
it('按款色下达保留跨尺码同色明细，有任意占用时禁止重复下达整色', () => {
  const line = { itemId: '9007199254740993123', itemCode: 'A', color: '红', used: '0.0000', productionLineId: '1' };
  const choices = colorChoices([
    line,
    { ...line, productionLineId: '2', used: '1.0000' },
    { ...line, productionLineId: '3', color: '蓝' },
    { ...line, productionLineId: '4', color: undefined },
  ]);
  expect(choices).toHaveLength(2);
  expect(choices[0]).toMatchObject({ ids: ['1', '2'], occupied: true });
  expect(choices[1]).toMatchObject({ ids: ['3'], occupied: false });
});
