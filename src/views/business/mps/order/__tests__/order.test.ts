import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import Form from '../form.vue';
import PickRows from '../components/pick.vue';
import MpsSourcePicker from '/@/components/business/mps/source-picker.vue';
import { routerKey, type Router } from 'vue-router';
import { total, numberIssue, useMpsAccess, checkSelection, changes } from '../access';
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
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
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
          rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column })))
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
    'a-space',
    'a-tag',
    'a-radio',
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
  async function picker(mode: 'single' | 'multiple' | 'order') {
    const picked = vi.fn();
    const app = renderer.createApp(MpsSourcePicker, { mode, productionLineId: line.productionLineId, onPick: picked });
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

describe('生产制单', () => {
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
  it('已审核制单只能反审核，无权不显示按钮', async () => {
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
