import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import Form from '../form.vue';
import DemandPicker from '../demand-picker.vue';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  getDownload: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  warning: vi.fn(),
  allocate: vi.fn(),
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
          { field: { code: 'notice_note', anchor: 'rows.lines', name: '配库说明', kind: 'TEXT', active: true }, edit: true, create: true },
          { field: { code: 'notice_private', anchor: 'rows.lines', name: '私有信息', kind: 'TEXT', active: true }, edit: false, create: false },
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
          rows.flatMap((record, index) => columns.map((column) => slots.bodyCell?.({ record, column, index })))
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
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('file-upload') }));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('section', {}, [slots.meta?.(), slots.default?.()]),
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
renderVue(Form, '../form.vue');
renderVue(DemandPicker, '../demand-picker.vue');

const cleanups: (() => void)[] = [];
function mount() {
  const app = renderer.createApp(Form, { kind: 'fabric' });
  app.directive('privilege', {});
  app.component('a-modal', container('modal'));
  app.component('a-input-search', container('search'));
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-button',
    'a-spin',
    'router-link',
    'a-space',
    'a-tag',
    'a-radio',
    'a-alert',
    'a-tabs',
    'a-tab-pane',
    'a-input',
    'a-pagination',
    'a-menu-item',
    'a-form',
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
            h(tag, attrs, [slots.default?.(), slots.action?.()]),
      })
    );
  }
  const root = node('root');
  const editor = app.mount(root) as InstanceType<typeof Form>;
  cleanups.push(() => app.unmount());
  const panel = () => all(root).find((el) => el.type === 'panel')!.props;
  return { editor, root, panel };
}
beforeEach(() => {
  api.denied.clear();

  vi.clearAllMocks();
});
afterEach(() => {
  cleanups.splice(0).forEach((unmount) => unmount());
});

const id = '9007199254740993123';
vi.mock('../allocation.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ dirty: false, submit: api.allocate });
      return () => h('allocation');
    },
  }),
}));
const choice = {
  value: '12/34/56', label: 'MO01 · 第1行 · 用料1', remaining: '0.00000011', materialId: '3', materialIdLabel: '面料甲',
};
const base = '/admin/notice/fabric';
const line = {
  id: '9007199254740993124',
  demand: '12/34/56',
  demandLabel: 'MO01 · 第1行 · 用料1',
  materialId: '3',
  materialIdLabel: '面料甲',
  remaining: '10',
  quantity: '2',
  lineRemark: '备注',
  rowExtensions: { notice_note: ['快件'], notice_private: ['只读'] },
};
const record = {
  id,
  version: 0,
  status: 'DRAFT',
  number: 'LN01',
  date: '2026-12-01',
  sourceType: 'plan',
  sourceId: '12',
  sourceIdLabel: 'MO01',
  warehouseId: '45',
  warehouseIdLabel: '仓库甲',
  lines: [line],
};
describe('领料通知操作', () => {
  it.each(['stock', 'style'] as const)('按独立 %s 来源选料，锁定已选仓并在保存后按原键回读', async (sourceType) => {
    const { editor, root, panel } = mount();
    await editor.showModal();
    await settle();
    const field = (label: string) => all(root).find(el => el.props['aria-label'] === label)!.props;
    field('来源类型').onChange(sourceType);
    await settle();
    const stock = sourceType === 'stock';
    const sourceId = stock ? '45' : '12';
    const sourceIdLabel = stock ? '仓库甲' : '款号甲';
    field(stock ? '来源仓' : '来源款号').onOptionChange(sourceId, sourceIdLabel);
    if (!stock) field('发料仓').onOptionChange('45', '仓库甲');
    await settle();
    expect(panel().draft.warehouseId).toBe('45');
    const demand = sourceType + '/9007199254740993198/0';
    const item = { ...choice, value: demand, label: '用料甲' };
    api.getRequest.mockResolvedValueOnce({ data: [item] }).mockResolvedValueOnce({ data: [item] });
    await click(root, stock ? '导入库存物料' : '导入款 BOM');
    const table = all(root).find(el => el.type === 'table' && el.props['data-source']?.[0]?.value === demand)!;
    table.props['custom-row'](item).onDblclick();
    await settle();
    expect(panel().draft.lines[0].quantity).toBe(stock ? item.remaining : undefined);
    if (!stock) panel().draft.lines[0].quantity = item.remaining;
    field('发料仓').onOptionChange('46', '仓库乙');
    expect(panel().draft.warehouseId).toBe('45');
    const date = panel().draft.date;
    api.postRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: {
      ...record, date, sourceType, sourceId, sourceIdLabel, version: 2, lines: [{ ...line, demand, quantity: item.remaining }],
    } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(base, {
      date, sourceType, sourceId, warehouseId: '45', lines: [{ demand, quantity: item.remaining }],
    }, undefined);
    expect(panel().draft).toMatchObject({ id, sourceId, sourceType, version: 2, lines: [{ id: line.id, demand }] });
    expect(panel().dirty).toBe(false);
  });

  it('分批审核保留稳定行键、数量精度和计划日期，完成后读取新单', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record }).mockResolvedValueOnce({ data: { ...record, id: '109', status: 'APPROVED', applicationId: id } });
    api.postRequest.mockResolvedValueOnce({ data: '109' });
    api.confirm.mockImplementation(() => ({ destroy: vi.fn() }));
    await editor.showModal(id);
    await settle();
    await click(root, '拆批审核');
    Object.assign(panel().draft.plan, { splitLineId: line.id, splitQuantity: '1.00000001', planDate: '2026-12-29' });
    await settle();
    await click(root, '拆批审核');
    await api.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(api.postRequest).toHaveBeenCalledWith(base + '/transitions/split', {
      id, version: 0, splitLineId: line.id, splitQuantity: '1.00000001', planDate: '2026-12-29',
    });
    expect(panel().draft.id).toBe('109');
    expect(panel().draft.plan).toEqual({});
  });
  it('生产任务可以只带订单和仓库，复核后进入草稿，不主动选择制单', async () => {
    const { editor, panel } = mount();
    api.getRequest
      .mockResolvedValueOnce({ data: [{ value: '12', label: 'MO01' }] })
      .mockResolvedValueOnce({ data: [{ value: '45', label: '仓库甲' }] });
    await editor.showModal(undefined, false, false, { sourceId: '12', warehouseId: '45', active: () => true });
    await settle();
    expect(panel().draft).toMatchObject({ sourceId: '12', sourceIdLabel: 'MO01', warehouseId: '45', warehouseIdLabel: '仓库甲' });
    expect(panel().draft.mpsId).toBeUndefined();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('从已审制单跳转时复核来源和制单关系，仅带入授权标签', async () => {
    const { editor, panel } = mount();
    api.getRequest
      .mockResolvedValueOnce({ data: [{ value: '12', label: 'MO01' }] })
      .mockResolvedValueOnce({ data: [{ value: '22', label: 'ZD07' }] });
    await editor.showModal(undefined, false, false, { sourceId: '12', mpsId: '22', active: () => true });
    await settle();
    expect(panel().draft).toMatchObject({ sourceId: '12', sourceIdLabel: 'MO01', sourceType: 'plan', mpsId: '22', mpsIdLabel: 'ZD07', lines: [] });
    expect(api.getRequest).toHaveBeenCalledWith(base + '/options', { field: 'mpsId', sourceType: 'plan', sourceId: '12' });
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('跳转制单不属于该生产订单时不打开空白通知', async () => {
    const { editor, panel } = mount();
    api.getRequest
      .mockResolvedValueOnce({ data: [{ value: '12', label: 'MO01' }] })
      .mockResolvedValueOnce({ data: [{ value: '33', label: 'ZD08' }] });
    await editor.showModal(undefined, false, false, { sourceId: '12', mpsId: '22', active: () => true });
    await settle();
    expect(panel().open).toBe(false);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('不可选'));
  });
  it('空通知切至本单已审制单后一次带回制单和需求，保存后回读原键及新版本', async () => {
    const { editor, root, panel } = mount();
    await editor.showModal();
    await settle();
    all(root).find(el => el.props['aria-label'] === '来源单')!.props.onOptionChange('12', 'MO01');
    all(root).find(el => el.props['aria-label'] === '发料仓')!.props.onOptionChange('45', '仓库甲');
    await settle();
    const selected = { ...choice, remaining: '2' };
    api.getRequest.mockResolvedValueOnce({ data: [choice] }).mockResolvedValueOnce({ data: [selected] })
      .mockResolvedValueOnce({ data: [selected] }).mockResolvedValueOnce({ data: [{ value: '22', label: '制单甲' }] });
    await click(root, '选择来源明细');
    all(root).find(el => el.props['aria-label'] === '按生产制单导入需求')!.props.onOptionChange('22', '制单甲');
    await settle();
    const table = all(root).find(el => el.type === 'table' && el.props['data-source']?.[0]?.value === choice.value)!;
    table.props.onRowsChange([selected]);
    await settle();
    await click(root, '勾选当前待领');
    expect(panel().draft.mpsId).toBeUndefined();
    await click(root, '带入所选');
    expect(panel().draft).toMatchObject({ mpsId: '22', mpsIdLabel: '制单甲', lines: [{ demand: selected.value, quantity: '2' }] });
    const date = panel().draft.date;
    api.postRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: { ...record, date, version: 1, mpsId: '22', mpsIdLabel: '制单甲' } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(base, {
      date, sourceType: 'plan', sourceId: '12', warehouseId: '45', mpsId: '22', lines: [{ demand: selected.value, quantity: '2' }],
    }, undefined);
    expect(panel().open).toBe(true);
    expect(panel().draft).toMatchObject({ id, version: 1, mpsId: '22', mpsIdLabel: '制单甲', lines: [{ id: line.id }] });
    expect(panel().dirty).toBe(false);
  });
  it('新建选择来源与仓库，带入来源明细后仅保存可写内容', async () => {
    const { editor, root, panel } = mount();
    await editor.showModal();
    await settle();
    const source = all(root).find((el) => el.props['aria-label'] === '来源单')!;
    const warehouse = all(root).find((el) => el.props['aria-label'] === '发料仓')!;
    source.props.onOptionChange('12', 'MO01');
    warehouse.props.onOptionChange('45', '仓库甲');
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: [choice] }).mockResolvedValueOnce({ data: [choice] });
    await click(root, '选择来源明细');
    const table = all(root).find(el => el.type === 'table' && el.props['data-source']?.[0]?.value === line.demand)!;
    table.props['custom-row'](choice).onDblclick();
    await settle();
    const date = panel().draft.date;
    expect(panel().dirty).toBe(true);
    api.postRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: { ...record, date, version: 2, lines: [{ ...line, quantity: '0.00000011' }] } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      base,
      { date, sourceType: 'plan', sourceId: '12', warehouseId: '45', lines: [{ demand: line.demand, quantity: '0.00000011' }] },
      undefined
    );
    expect(panel().open).toBe(true);
    expect(panel().draft).toMatchObject({ id, version: 2, number: record.number, lines: [{ id: line.id }] });
    expect(panel().dirty).toBe(false);
    panel().draft.lines[0].quantity = '1';
    api.putRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockRejectedValueOnce(new Error('read failed'));
    await settle();
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.putRequest).toHaveBeenCalledWith(base, { id, version: 2, lines: [{ id: line.id, quantity: '1' }] }, undefined);
    expect(panel().open).toBe(true);
    expect(content(root)).not.toContain('保存草稿');
  });
  it('复制清除只读字段和历史配库，不夹带无权备注和私有动态列', async () => {
    api.denied.add('write:noticeFabricCreate.lineRemark');
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'ALLOCATED', allocations: [{ lineId: line.id, lotId: '42' }] } });
    const { editor, panel, root } = mount();
    await editor.showModal(id, true);
    await settle();
    expect(panel().draft).not.toHaveProperty('allocations');
    expect(panel().draft.lines[0]).not.toHaveProperty('id');
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([{ demand: line.demand, quantity: '2', rowExtensions: { notice_note: ['快件'] } }]);
  });
  it('修改保留长主键与版本，超限先拦截，动态值按变更提交', async () => {
    api.getRequest.mockResolvedValueOnce({ data: record });
    const { editor, root, panel } = mount();
    await editor.showModal(id);
    await settle();
    panel().draft.lines[0].quantity = '10.00000001';
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('可通知数量'));
    panel().draft.lines[0].quantity = '2';
    panel().draft.lines[0].rowExtensions.notice_note = ['普通'];
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      base,
      { id, version: 0, lines: [{ id: line.id, rowExtensions: { notice_note: ['普通'] } }] },
      undefined
    );
  });
  it('配库后重读同一张通知，转单使用最新版本且不重传配库内容', async () => {
    const proposed = [{ lineId: line.id, lotId: '42', quantity: '2' }];
    const { editor, root } = mount();
    api.getRequest
      .mockResolvedValueOnce({ data: { ...record, status: 'APPROVED' } })
      .mockResolvedValueOnce({ data: { ...record, status: 'ALLOCATED', version: 1, allocations: proposed } })
      .mockResolvedValueOnce({ data: { ...record, status: 'TRANSFERRED', version: 2, allocations: proposed } });
    api.allocate.mockReturnValue(proposed);
    api.confirm.mockImplementation(() => ({ destroy: vi.fn() }));
    await editor.showModal(id, false, true);
    await settle();
    expect(content(root)).not.toContain('保存草稿');
    await click(root, '配库');
    await api.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(api.postRequest).toHaveBeenCalledWith(base + '/transitions/allocate', { id, version: 0, allocations: proposed });
    await click(root, '转领料');
    await api.confirm.mock.calls[1][0].onOk();
    await settle();
    expect(api.postRequest).toHaveBeenCalledWith(base + '/transitions/transfer', { id, version: 1 });
    expect(content(root)).toContain('已转领料');
  });
});
