import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import { applyPageSettings, PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
import SamplePicker from '../sample-picker.vue';
import Form from '../form.vue';
import { changes, lineChanges, headerConditions, quantityIssue } from '../access';
import { finishedApi } from '/@/api/business/quality/finished/finished-api';
import { type Inspection } from '/@/api/business/quality/finished/finished-model';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  getDownload: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  warning: vi.fn(),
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
          { field: { code: 'qc_note', anchor: 'rows.lines', name: '明细追溯', kind: 'TEXT', active: true }, edit: true, create: true },
          { field: { code: 'qc_private', anchor: 'rows.lines', name: '私有信息', kind: 'TEXT', active: true }, edit: false, create: false },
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
const filtered = ref(false);
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ hasQuery: filtered, reset: () => { filtered.value = false; } });
      return () => {
        const columns = attrs.columns as { dataIndex: string }[];
        const rows = (attrs.dataSource ?? attrs['data-source']) as Record<string, unknown>[];
        return h(
          'table',
          attrs,
          rows.flatMap((record, index) => columns.map((column) => slots.bodyCell?.({ record, column, index, text: record[column.dataIndex] })))
        );
      };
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
vi.mock('/@/views/business/quality/criterion/components/criterion-picker.vue', () => ({ default: container('criterion-picker') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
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
renderVue(Form, '../form.vue');
renderVue(SamplePicker, '../sample-picker.vue');

const cleanups: (() => void)[] = [];
function mount() {
  const app = renderer.createApp(Form);
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-form',
    'a-radio-group',
    'a-button',
    'a-spin',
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
  const field = (name: string) => all(root).find((item) => item.props['aria-label'] === name)!.props;
  const find = (tag: string) => all(root).find((item) => item.type === tag)!.props;
  return { editor, root, panel, field, find };
}
beforeEach(() => {
  api.denied.clear();
  filtered.value = false;

  vi.clearAllMocks();
});
afterEach(() => {
  cleanups.splice(0).forEach((unmount) => unmount());
});

const id = '9007199254740993123';
const base = '/admin/quality/finished';
const origin = { mpsId: id, mpsLineId: '9007199254740993124' };
const preview = {
  ...origin,
  mpsNo: 'MPS-01',
  planName: '成品版一',
  lineQuantity: '8',
  availableQty: 7,
  batchQty: 7,
  lines: [
    { sourceKey: 'SIZE-1', kind: 'SIZE', label: '袖长', standard: '40.00', tolerance: '0.5' },
    { sourceKey: 'MATERIAL-1', kind: 'MATERIAL', label: '纽扣' },
    { sourceKey: 'CRAFT-1', kind: 'CRAFT', label: '压线' },
  ],
};
const approved: Inspection = { id, version: 3, status: 'APPROVED', inspectionQty: '4', badQty: '1', passed: false };
describe('成品检验与复检', () => {
  it('样品选单按公司设置分页，已选条数失效时重新查第一页', async () => {
    const previous = { defaultSize: PAGE_SIZE, options: PAGE_SIZE_OPTIONS.map(Number) };
    const app = renderer.createApp(SamplePicker);
    app.provide(ssrContextKey, { modules: new Set() });
    for (const tag of ['a-modal', 'a-form', 'a-form-item', 'a-input-search', 'a-select', 'a-pagination']) app.component(tag, container(tag));
    const root = node('root');
    try {
      applyPageSettings({ defaultSize: 35, options: [35, 70] });
      api.getRequest.mockResolvedValueOnce({ data: { total: 138, list: [] } }).mockResolvedValueOnce({ data: { total: 138, list: [] } });
      app.mount(root);
      await settle();
      const pagination = () => all(root).find((el) => el.type === 'a-pagination')!.props;
      expect(api.getRequest).toHaveBeenLastCalledWith('/admin/sample/order/page', expect.objectContaining({ pageSize: 35, status: 'APPROVED' }));
      expect(pagination()['page-size']).toBe(35);
      applyPageSettings({ defaultSize: 70, options: [70] });
      await settle();
      expect(api.getRequest).toHaveBeenLastCalledWith('/admin/sample/order/page', expect.objectContaining({ pageSize: 70, pageNum: 1 }));
      expect(pagination()['page-size']).toBe(70);
    } finally {
      app.unmount();
      applyPageSettings(previous);
    }
  });

  it('整批核对来源后按勾选顺序新增。批内重复、越限或有停用项时保留已有判定', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { ...origin, batchQty: 2, lines: [] } });
    const { editor, root, find, panel } = mount();
    await editor.showModal(undefined, origin);
    await settle();
    const pick = find('criterion-picker')['apply-batch'];
    const first = { item: { id, version: 0, name: '门襟', kind: 'ITEM', disabledFlag: false }, levels: [] };
    const second = { item: { ...first.item, id: '9007199254740993991', name: '袖口', version: 4 }, levels: [] };
    expect(pick([first, first])).toContain('重复');
    expect(pick([first, { item: { ...second.item, disabledFlag: true }, levels: [] }])).toContain('变化');
    expect(pick(Array(2001).fill(first))).toContain('两千');
    expect(panel().draft.lines).toEqual([]);
    expect(pick([second, first])).toBeUndefined();
    await settle();
    const lines = panel().draft.lines as NonNullable<Inspection['lines']>;
    expect(lines.map((line) => [line.label, line.criterionVersion, line.resultStatus])).toEqual([
      ['袖口', 4, 'PENDING'], ['门襟', 0, 'PENDING'],
    ]);
    expect(find('criterion-picker').remaining).toBe(1998);
    await click(root, '合格');
    expect(lines.map((line) => line.resultStatus)).toEqual(['PASS', 'PASS']);
    await click(root, '不合格');
    expect(api.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringContaining('2 项已有判定') }));
    expect(lines.map((line) => line.resultStatus)).toEqual(['PASS', 'PASS']);
    api.confirm.mock.calls[0][0].onOk();
    expect(lines.map((line) => line.resultStatus)).toEqual(['FAIL', 'FAIL']);
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('仅判定表头筛选命中的行，确认期间切换范围不可再套用原选择', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { ...origin, batchQty: 2, lines: [] } });
    const { editor, root, find, panel } = mount();
    await editor.showModal(undefined, origin);
    await settle();
    const pick = find('criterion-picker')['apply-batch'];
    const values = ['袖口', '衣身', '拉链'].map((name, key) => ({
      item: { id: '9' + key, name, version: 1, kind: 'ITEM', disabledFlag: false }, levels: [],
    }));
    expect(pick(values)).toBeUndefined();
    await settle();
    const lines = panel().draft.lines as NonNullable<Inspection['lines']>;
    filtered.value = true;
    find('table').onLocalRows([lines[2], lines[0]]);
    await settle();
    expect(content(root)).toContain('筛选内判定（2 项）');
    await click(root, '合格');
    expect(lines.map((line) => line.resultStatus)).toEqual(['PASS', 'PENDING', 'PASS']);
    await click(root, '不合格');
    find('table').onLocalRows([lines[2], lines[1]]);
    await settle();
    api.confirm.mock.calls[0][0].onOk();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('筛选范围已变化'));
    expect(lines.map((line) => line.resultStatus)).toEqual(['PASS', 'PENDING', 'PASS']);
  });
  it('检验项目单独选用，防重复，逐项拍图，并保留版本与长主键', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { ...origin, batchQty: 2, lines: [] } });
    const { editor, root, find, field, panel } = mount();
    await editor.showModal(undefined, origin);
    await settle();
    const item = { id, version: 0, name: '洗标', kind: 'ITEM', disabledFlag: false };
    const pick = find('criterion-picker')['apply-batch'];
    expect(pick([{ item, levels: [] }])).toBeUndefined();
    await settle();
    expect(find('criterion-picker').existing(item)).toBe('已带入');
    expect(pick([{ item, levels: [] }])).toContain('重复');
    expect(panel().draft.lines).toHaveLength(1);
    field('实检件数')['onUpdate:value']('2');
    field('项目检验结果')['onUpdate:value']('PASS');
    find('upload').onChange([{ id: '9007199254740993130' }]);
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      base,
      expect.objectContaining({
        lines: [
          {
            sourceKey: 'RESULT-' + id,
            criterionId: id,
            criterionVersion: 0,
            resultStatus: 'PASS',
            resultImages: '9007199254740993130',
          },
        ],
      }),
      undefined
    );
  });
  it('撤回项目定义权限时隐藏选用入口', async () => {
    api.denied.add('qualityCriterion.name');
    api.getRequest.mockResolvedValueOnce({ data: { ...origin, batchQty: 1, lines: [] } });
    const { editor, root } = mount();
    await editor.showModal(undefined, origin);
    await settle();
    expect(all(root).some((item) => item.type === 'criterion-picker')).toBe(false);
  });
  it('产前图、工艺图和部位分开绑定，图片编号不转换为数字', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { ...origin, batchQty: 3, lines: [{ kind: 'CRAFT', label: '缝制', sourceKey: 'CRAFT-1' }] } });
    const { editor, field, root, panel } = mount();
    await editor.showModal(undefined, origin);
    await settle();
    field('实检件数')['onUpdate:value']('3');
    field('项目判定')['onUpdate:value'](true);
    field('检验工艺部位')['onUpdate:value']('袖口');
    const craft = all(root).find((item) => item.type === 'upload' && item.props['button-text'] === '添加工艺图');
    expect(craft).toBeTruthy();
    craft!.props.onChange([{ id: '9007199254740993128' }]);
    expect(panel().draft.lines[0].craftImages).toBe('9007199254740993128');
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      base,
      expect.objectContaining({ lines: [{ sourceKey: 'CRAFT-1', qualified: true, craftPosition: '袖口', craftImages: '9007199254740993128' }] }),
      undefined
    );
  });
  it('产前图片按独立权限保存', async () => {
    api.denied.add('finishedInspection.defectImages');
    api.getRequest.mockResolvedValueOnce({ data: { ...origin, batchQty: 1, lines: [] } });
    const { editor, field, root, find } = mount();
    await editor.showModal(undefined, origin);
    await settle();
    field('实检件数')['onUpdate:value']('1');
    find('upload').onChange([{ id: '9007199254740993129' }]);
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(base, expect.objectContaining({ prenatalImages: '9007199254740993129' }), undefined);
  });
  it('只有样单权限也能录入检验阶段、洗后实测和缺陷，提交带样单及尺寸版本', async () => {
    api.denied.add('mps:order:query');
    const source = { sampleId: id, sampleLineId: '9007199254740993199' };
    api.getRequest.mockResolvedValueOnce({
      data: {
        ...source,
        sampleNo: 'SAMPLE-A',
        sampleVersion: 3,
        gradeVersion: 7,
        batchQty: 2,
        lineQuantity: '2',
        lines: [{ sourceKey: 'GRADE-1', kind: 'SIZE', label: '袖长', standard: '40', tolerance: '1', negativeTolerance: '0.5', washStandard: '38' }],
      },
    });
    const { editor, root, field } = mount();
    await editor.showModal(undefined, source);
    await settle();
    expect(content(root)).toContain('SAMPLE-A');
    field('检验阶段')['onUpdate:value']('MIDDLE');
    field('实检件数')['onUpdate:value']('2');
    field('实测值')['onUpdate:value']('40');
    field('洗后实测值')['onUpdate:value']('37.4');
    field('轻微缺陷数')['onUpdate:value']('2');
    field('项目轻微缺陷数')['onUpdate:value']('1');
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('缺陷描述'));
    field('缺陷描述')['onUpdate:value']('洗后偏短');
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      base,
      expect.objectContaining({
        ...source,
        sampleVersion: 3,
        gradeVersion: 7,
        expectedPlanId: '0',
        inspectionStage: 'MIDDLE',
        minorQty: '2',
        lines: [{ sourceKey: 'GRADE-1', actual: '40', washActual: '37.4', minorDefects: '1' }],
      }),
      undefined
    );
  });
  it('有制单权限也不能绕过样单配码授权', async () => {
    api.denied.add('finishedInspection.sampleLineId');
    const { editor } = mount();
    await editor.showModal(undefined, { sampleId: id, sampleLineId: '5' });
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('从制单带入长主键，改送检日重新匹配，保留实测值。未填判定和超差未描述不允许保存', async () => {
    api.getRequest
      .mockResolvedValueOnce({ data: { ...preview, planId: '12', mpsVersion: 2 } })
      .mockResolvedValueOnce({ data: { ...preview, planName: '成品版二', planId: '13', mpsVersion: 3 } });
    const { editor, root, field, find, panel } = mount();
    await editor.showModal(undefined, origin);
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith(base + '/preview', expect.objectContaining(origin));
    expect(content(root)).toContain('成品版一');
    field('送检件数')['onUpdate:value']('6');
    field('实检件数')['onUpdate:value']('4');
    field('实测值')['onUpdate:value']('40.50000001');
    await field('送检日期').onChange(null, '2025-01-08');
    await settle();
    expect(content(root)).toContain('成品版二');
    expect(panel().draft.lines[0].actual).toBe('40.50000001');
    filtered.value = true;
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith('检验明细第 2 行，请选择合格或不合格');
    expect(filtered.value).toBe(false);
    expect(content(all(root).find((item) => item.type === 'table')!)).toContain('2纽扣');
    field('项目判定')['onUpdate:value'](true);
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith('检验明细第 3 行，请选择合格或不合格');
    expect(content(all(root).find((item) => item.type === 'table')!)).toContain('3压线');
    field('项目判定')['onUpdate:value'](false);
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('缺陷描述'));
    expect(api.postRequest).not.toHaveBeenCalled();
    field('缺陷描述')['onUpdate:value']('袖长超差、压线不齐');
    find('upload').onChange([{ id: '9007199254740993125' }]);
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      base,
      {
        ...origin,
        date: '2025-01-08',
        mpsVersion: 3,
        expectedPlanId: '13',
        batchQty: '6',
        inspectionQty: '4',
        badQty: '0',
        defect: '袖长超差、压线不齐',
        defectImages: '9007199254740993125',
        lines: [
          { sourceKey: 'SIZE-1', actual: '40.50000001' },
          { sourceKey: 'MATERIAL-1', qualified: true },
          { sourceKey: 'CRAFT-1', qualified: false },
        ],
      },
      undefined
    );
  });
  it.each([true, false])('预览未匹配到方案，制单版本为 0，按方案查看权 %s 校验未匹配状态', async (visible) => {
    if (!visible) api.denied.add('quality:plan:query');
    api.getRequest.mockResolvedValueOnce({ data: { ...origin, batchQty: 2, lineQuantity: '2', mpsVersion: 0, lines: [] } });
    const { editor, root, field } = mount();
    await editor.showModal(undefined, origin);
    await settle();
    field('实检件数')['onUpdate:value']('1');
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      base,
      {
        ...origin,
        date: expect.any(String),
        inspectionQty: '1',
        badQty: '0',
        batchQty: '2',
        mpsVersion: 0,
        ...(visible ? { expectedPlanId: '0' } : {}),
      },
      undefined
    );
  });
  it('新增权限不替代复检，只允许从已审不合格单发起', async () => {
    const { editor } = mount();
    await editor.startRecheck({ ...approved, passed: true });
    await editor.startRecheck({ ...approved, status: 'DRAFT' });
    api.denied.add('quality:finished:recheck');
    await editor.startRecheck(approved);
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('仅有复检权限，实检数受原单不良数限制，只传原单版本与主键', async () => {
    api.denied.add('quality:finished:add');
    api.denied.add('write:finishedInspectionCreate.mpsId');
    api.getRequest.mockResolvedValueOnce({ data: { ...preview, availableQty: 1, batchQty: 1, lines: [], parentId: id } });
    const { editor, root, field } = mount();
    await editor.startRecheck({ ...approved, date: '2999-01-01' });
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith(base + '/preview', { parentId: id, date: '2999-01-01' });
    field('实检件数')['onUpdate:value']('2');
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    field('实检件数')['onUpdate:value']('1');
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      base + '/rechecks',
      { parentId: id, parentVersion: 3, date: '2999-01-01', batchQty: '1', inspectionQty: '1', badQty: '0' },
      undefined
    );
  });
  it('草稿修改锁定日期和来源，缺陷无查看权限时图片不可访问，动态行只改有权字段', async () => {
    api.denied.add('finishedInspection.defectImages');
    api.denied.add('write:finishedInspection.note');
    const row = {
      ...preview.lines[0],
      id: '8888',
      actual: '40.5',
      qualified: true,
      note: '受控',
      rowExtensions: { qc_note: ['旧值'], qc_private: ['隐藏'] },
    };
    api.getRequest.mockResolvedValueOnce({
      data: { ...preview, id, status: 'DRAFT', version: 6, inspectionQty: 3, badQty: 0, date: '2026-12-25', lines: [row] },
    });
    const { editor, root, panel, field } = mount();
    await editor.showModal(id);
    await settle();
    expect(all(root).some((item) => item.props['aria-label'] === '送检日期')).toBe(false);
    expect(all(root).some((item) => item.type === 'upload')).toBe(false);
    field('实测值')['onUpdate:value']('40.10');
    Object.assign(panel().draft.lines[0], { note: '不准提交', rowExtensions: { qc_note: ['新值'], qc_private: ['禁改'] } });
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      base,
      { id, version: 6, lines: [{ id: '8888', sourceKey: 'SIZE-1', actual: '40.1', rowExtensions: { qc_note: ['新值'] } }] },
      undefined
    );
  });
  it('缺少明细组新增权限时显示权限提示并停止', async () => {
    api.denied.add('write:finishedInspectionCreate.lines');
    api.getRequest.mockResolvedValueOnce({ data: preview });
    const { editor, panel } = mount();
    await editor.showModal(undefined, origin);
    await settle();
    expect(panel().open).toBe(false);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('实测值'));
  });
  it('来源键因明细缺权被裁剪时禁止编辑明细与动态列，单头授权字段仍可正常保存', async () => {
    api.getRequest.mockResolvedValueOnce({
      data: { ...preview, id, status: 'DRAFT', version: 0, inspectionQty: '1', badQty: '0', lines: [{ id: '1', kind: 'SIZE', actual: '10' }] },
    });
    const { editor, root, field } = mount();
    await editor.showModal(id);
    await settle();
    expect(all(root).some((n) => n.props['aria-label'] === '实测值')).toBe(false);
    field('备注')['onUpdate:value']('补记');
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(base, { id, version: 0, remark: '补记' }, undefined);
  });
  it('缺少尺寸公差查看权时不允许修改任何技术明细，单头仍能全检带入', async () => {
    api.denied.add('finishedInspection.tolerance');
    api.getRequest.mockResolvedValueOnce({
      data: { ...preview, id, status: 'DRAFT', version: 2, inspectionQty: 3, badQty: 0, lines: [{ ...preview.lines[0], id: '1', actual: '40' }] },
    });
    const { editor, root, field } = mount();
    await editor.showModal(id);
    await settle();
    expect(all(root).some((item) => ['实测值', '项目说明'].includes(item.props['aria-label']))).toBe(false);
    await click(root, '全检带入件数');
    expect(field('实检件数').value).toBe(7);
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(base, { id, version: 2, inspectionQty: '7' }, undefined);
  });
  it('状态动作独立提交，避免携带草稿及价格等非目标字段', async () => {
    for (const [op, route] of [
      ['approve', 'approvals'],
      ['unapprove', 'revocations'],
      ['void', 'voids'],
    ] as const) {
      await finishedApi.transition(op, approved);
      expect(api.putRequest).toHaveBeenCalledWith(base + '/' + route, { id, version: 3 });
    }
  });
  it('拒绝越界数量，保留 false、清空和无变更语义', () => {
    for (const n of ['0', '-1', '1.25', '1000000000', '3']) expect(quantityIssue({ inspectionQty: n }, '2')).toBeTruthy();
    expect(quantityIssue({ batchQty: '9', inspectionQty: '1' }, '8')).toContain('送检件数不能超过');
    expect(quantityIssue({ batchQty: '4', inspectionQty: '5' }, '8')).toContain('实检件数不能超过送检件数');
    expect(quantityIssue({ batchQty: '40', inspectionQty: '8', badQty: '1' }, '100')).toBeUndefined();
    expect(quantityIssue({ inspectionQty: '2', badQty: '3' })).toContain('不良');
    expect(quantityIssue({ inspectionQty: '2', badQty: '0' }, '2')).toBeUndefined();
    expect(changes({ ...approved, defect: '', badQty: '0' }, { ...approved, defect: '旧值' }, (k) => k === 'defect')).toEqual({ defect: '' });
    expect(lineChanges({ sourceKey: '1', kind: 'SIZE', qualified: false, actual: '1.0000' }, { sourceKey: '1', actual: '1' }, () => true)).toEqual({
      sourceKey: '1',
    });
  });
  it('导出条件仅沿用有权且服务端支持的列，后续输入不会改变已查询条件', () => {
    const input = {
      pageNum: 1,
      pageSize: 10,
      headerFilters: [
        { field: 'defect', value: 'x' },
        { field: 'status', value: 'DRAFT' },
      ],
      headerSort: { field: 'badQty', asc: true },
    };
    const query = headerConditions(input, (k) => k !== 'badQty');
    input.headerFilters[1].value = 'VOID';
    expect(query.headerFilters).toEqual([{ field: 'status', value: 'DRAFT' }]);
    expect(query.headerSort).toBeUndefined();
  });
});
