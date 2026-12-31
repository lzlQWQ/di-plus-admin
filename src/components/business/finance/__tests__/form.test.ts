import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import Form from '/@/components/business/finance/form.vue';
import FreightEstimate from '/@/components/business/finance/freight-estimate.vue';
import OriginPicker from '/@/components/business/finance/origin-picker.vue';
import SubjectPreview from '/@/components/business/finance/components/subject-preview.vue';
import MatchPanel from '/@/components/business/finance/match-panel.vue';
import type { Kind } from '/@/api/business/finance/finance-api';
import { config } from '/@/api/business/finance/finance-model';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  getDownload: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  confirm: vi.fn(),

  denied: new Set<string>(),
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({
  message: { warning: api.warning, success: api.success, info: vi.fn() },
  Modal: { confirm: api.confirm },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    get permissionVersion() { return revision.value; },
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
          { field: { code: 'finance_note', anchor: 'rows.lines', name: '核销说明', kind: 'TEXT', active: true }, edit: true, create: true },
          { field: { code: 'finance_private', anchor: 'rows.lines', name: '原单附件', kind: 'TEXT', active: true }, edit: false, create: false },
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
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
vi.mock('/@/components/support/file-preview/index.vue', () => ({ default: container('preview') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose, emit }) {
      const hasQuery = VueRuntime.ref(false);
      expose({ hasQuery, reset() { hasQuery.value = false; } });
      function filterRows(rows: object[]) {
        hasQuery.value = true;
        emit('queryChange');
        emit('localRows', rows);
      }
      return () => {
        const columns = attrs.columns as object[];
        const rows = (attrs.dataSource ?? attrs['data-source']) as object[];
        return h(
          'table',
          { ...attrs, filterRows },
          [slots.action?.(), ...rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column })))]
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
renderVue(FreightEstimate, '../freight-estimate.vue');
renderVue(OriginPicker, '../origin-picker.vue');
renderVue(SubjectPreview, '../components/subject-preview.vue');
renderVue(Form, '../form.vue');
renderVue(MatchPanel, '../match-panel.vue');

const revision = VueRuntime.ref(0);
const cleanups: (() => void)[] = [];
function mount(kind: Kind, previewOnly = false) {
  const app = renderer.createApp(Form, { kind, previewOnly });
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-button',
    'a-spin',
    'a-space',
    'a-tag',
    'a-radio',
    'a-radio-group',
    'a-checkbox',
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
const record = {
  id,
  version: 0,
  number: 'R1001',
  status: 'DRAFT',
  date: '2026-12-26',
  partnerType: 'CUSTOMER',
  partnerId: '15',
  partnerName: '客户甲',
  currencyId: '31',
  currencyName: '人民币',
  exchangeRate: '1.000000',
  accountId: '38',
  receiptNo: 'A101',
  remark: '待核',
  lines: [{ id: '9007199254740993124', subjectId: '201', amount: '35.53', reason: '应收调整' }],
};

describe('双向核销与往来科目', () => {
  const posted = { ...record, status: 'POSTED', totalAmount: '35.53' };
  it('台账追溯只读原单，不开放核销、冲销或复制新建', async () => {
    const { editor, panel, root } = mount('advance', true);
    await editor.showModal();
    await editor.showModal(id, true);
    expect(api.getRequest).not.toHaveBeenCalled();
    api.getRequest.mockResolvedValueOnce({ data: posted });
    await editor.showModal(id);
    await settle();
    expect(panel().title).toContain('R1001');
    expect(content(root)).not.toMatch(/冲销|保存草稿|添加明细/);
    expect(all(root).some((item) => item.props.tab === '预收抵扣')).toBe(false);
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  const target = {
    sourceVersion: 0,
    targetId: '9007199254740993333',
    targetKind: 'receivableopening',
    targetNumber: 'AR-001',
    targetVersion: 7,
    remaining: '12.34',
  };
  const row = {
    ...target,
    id: '9007199254740993222',
    version: 2,
    status: 'DRAFT',
    amount: '3.56',
    sourceId: id,
    sourceKind: 'advance',
    sourceNumber: record.number,
    remark: '旧备注',
  };
  async function show(kind: Kind = 'advance', match = { ...row }, totalAmount = posted.totalAmount) {
    const document = config(kind).payable
      ? { ...posted, partnerType: 'SUPPLIER', totalAmount, lines: [{ ...record.lines[0], sourceId: '82', sourceType: 'FABRIC_PURCHASE' }] }
      : posted;
    api.getRequest.mockResolvedValueOnce({ data: document }).mockResolvedValueOnce({ data: { version: 0, remaining: '31.97', list: [match] } });
    const { editor, root } = mount(kind);
    await editor.showModal(id);
    await settle();
    const tabs = all(root).find((el) => el.type === 'a-tabs')!;
    tabs.props['onUpdate:activeKey']('matches');
    await settle();
    const table = all(root).find((el) => el.type === 'table' && el.props['row-key'] === 'id')!.props;
    const item = table['data-source'][0];
    table.onRowsChange([item]);
    await settle();
    table['custom-row'](item).onClick({ detail: 1 });
    await settle();
    return root;
  }
  const subject = { data: { subjectId: '202', subjectName: '默认科目' } };
  async function subjectDraft() {
    api.getRequest.mockResolvedValueOnce({
      data: {
        ...record,
        lines: [
          { ...record.lines[0], subjectName: '原科目甲' },
          { ...record.lines[0], id: '9007199254740993125', subjectId: '202' },
          { ...record.lines[0], id: '9007199254740993126', subjectId: '203', subjectName: '未选科目' },
        ],
      },
    });
    const { editor, root, panel } = mount('advance');
    await editor.showModal(id);
    await settle();
    await click(root, '添加明细');
    const table = all(root).find((el) => el.type === 'table' && typeof el.props['row-key'] === 'function')!.props;
    const select = async (...indices: number[]) => {
      table['row-selection'].onChange(indices.map((i) => table['row-key'](table['data-source'][i])));
      await settle();
    };
    const ids = () => panel().draft.lines.map((item: { subjectId?: string }) => item.subjectId);
    const preview = () => all(root).find((el) => el.type === 'panel' && el.props.title === '核对往来科目')!;
    const button = () => all(root).find((el) => el.type === 'a-button' && content(el) === '带入往来科目')?.props;
    return { editor, root, panel, table, select, ids, preview, button };
  }
  it('未勾选不读科目，勾选后核对全部影响，取消保留空白及原值', async () => {
    const { root, ids, select, preview, button } = await subjectDraft();
    expect(button()?.disabled).toBe(true);
    await button()?.onClick();
    expect(api.getRequest).toHaveBeenCalledTimes(1);
    await select(0, 1, 3);
    api.getRequest.mockResolvedValueOnce(subject);
    await click(root, '带入往来科目');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/finance/advance/partners/15/subject', { partnerType: 'CUSTOMER' });
    expect(content(preview())).toContain('已勾选 3 行补齐空白 1 行替换 0 行跳过 2 行');
    expect(content(preview())).toMatch(/原科目甲.*保留原科目.*相同，跳过.*未填写.*补齐空白/);
    expect(content(preview())).not.toContain('未选科目');
    expect(ids()).toEqual(['201', '202', '203', undefined]);
    await click(preview(), '取消');
    expect(preview()).toBeUndefined();
    expect(ids()).toEqual(['201', '202', '203', undefined]);
    expect(api.confirm).not.toHaveBeenCalled();
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it.each([false, true])('核对后同时带入所选空白行和明确同意替换的行，替换开关 %s', async (replace) => {
    const { root, select, ids, preview } = await subjectDraft();
    await select(0, 1, 3);
    api.getRequest.mockResolvedValueOnce(subject);
    await click(root, '带入往来科目');
    if (replace) {
      all(preview()).find((el) => el.type === 'a-checkbox')!.props['onUpdate:checked'](true);
      await settle();
      expect(content(preview())).toContain('替换 1 行跳过 1 行');
    }
    expect(ids()).toEqual(['201', '202', '203', undefined]);
    await click(preview(), replace ? '带入 2 行' : '带入 1 行');
    expect(ids()).toEqual([replace ? '202' : '201', '202', '203', '202']);
    expect(preview()).toBeUndefined();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('读取中筛选清空勾选，核对时更换往来对象，均不沿用旧选择', async () => {
    const { root, select, table, ids, preview, button } = await subjectDraft();
    await select(3);
    let finish!: (value: typeof subject) => void;
    api.getRequest.mockReturnValueOnce(new Promise<typeof subject>((resolve) => { finish = resolve; }));
    const request = button()!.onClick();
    table.onQueryChange();
    finish(subject);
    await request;
    await settle();
    expect(preview()).toBeUndefined();
    await select(3);
    api.getRequest.mockResolvedValueOnce(subject);
    await click(root, '带入往来科目');
    const apply = all(preview()).find((el) => el.type === 'a-button' && content(el) === '带入 1 行')!.props.onClick;
    all(root).find((el) => el.type === 'a-form' && el.props.model?.partnerId === '15')!.props.model.partnerId = '18';
    apply();
    await settle();
    expect(preview()).toBeUndefined();
    expect(ids()).toEqual(['201', '202', '203', undefined]);
  });
  it('核对表筛掉明细时禁止确认，恢复全部后才允许按所选范围带入', async () => {
    const { root, select, ids, preview } = await subjectDraft();
    await select(0, 3);
    api.getRequest.mockResolvedValueOnce(subject);
    await click(root, '带入往来科目');
    const table = all(preview()).find((el) => el.type === 'table')!.props;
    table.filterRows(table['data-source'].slice(0, 1));
    await settle();
    const apply = all(preview()).find((el) => el.type === 'a-button' && content(el) === '带入 1 行')!.props;
    expect(apply.disabled).toBe(true);
    apply.onClick();
    expect(ids()).toEqual(['201', '202', '203', undefined]);
    await click(preview(), '查看全部所选');
    await click(preview(), '带入 1 行');
    expect(ids()).toEqual(['201', '202', '203', '202']);
  });
  it('跨页勾选同一草稿，核对表可翻页且原行号稳定，未选行不带入', async () => {
    const { root, select, table, ids, preview } = await subjectDraft();
    const size = table['local-page'].pageSize;
    for (let i = 0; i < size; i++) await click(root, '添加明细');
    await select(...Array.from({ length: size + 1 }, (_, i) => i + 3));
    api.getRequest.mockResolvedValueOnce(subject);
    await click(root, '带入往来科目');
    const pages = all(preview()).find((el) => el.type === 'a-pagination')!.props;
    expect(pages.total).toBe(size + 1);
    pages.onChange(2, size);
    await settle();
    const details = all(preview()).find((el) => el.type === 'table')!.props;
    expect(details['local-page'].current).toBe(2);
    expect(details['data-source'].at(-1).position).toBe(size + 4);
    await click(preview(), '带入 ' + (size + 1) + ' 行');
    expect(ids()).toEqual(['201', '202', '203', ...Array(size + 1).fill('202')]);
  });
  it('关单后旧请求返回，不改原稿也不弹出上一个往来对象的科目', async () => {
    const { editor, select, panel, ids, preview, button } = await subjectDraft();
    const old = panel().draft.lines;
    await select(3);
    let finish!: (value: typeof subject) => void;
    api.getRequest.mockReturnValueOnce(new Promise<typeof subject>((resolve) => { finish = resolve; }));
    const request = button()!.onClick();
    panel().onClose();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, id: '19', partnerId: '22' } });
    await editor.showModal('19');
    finish(subject);
    await request;
    await settle();
    expect(preview()).toBeUndefined();
    expect(old[3].subjectId).toBeUndefined();
    expect(ids()).toEqual(['201']);
  });
  it('准备带入时收回客户科目查看权，确认不能落入草稿', async () => {
    const { root, select, ids, preview } = await subjectDraft();
    await select(3);
    api.getRequest.mockResolvedValueOnce(subject);
    await click(root, '带入往来科目');
    api.denied.add('customer.voucherSubjectId');
    await click(preview(), '带入 1 行');
    expect(ids()).toEqual(['201', '202', '203', undefined]);
  });
  it('无权查看客户默认科目时不显示带入入口', async () => {
    api.denied.add('customer.voucherSubjectId');
    const { button } = await subjectDraft();
    expect(button()).toBeUndefined();
  });
  it('仅对双方可导出的核销使用服务端下载接口', async () => {
    const root = await show();
    await click(root, '导出本单核销');
    expect(api.getDownload).toHaveBeenCalledWith('/admin/finance/advance/' + id + '/matches/exports');
    api.denied.add('finance:receivableopening:export');
    const denied = await show();
    expect(all(denied).find((el) => el.type === 'a-button' && content(el) === '导出本单核销')?.props.disabled).toBe(true);
  });
  it('选择目标前单据版本发生变化，关闭选择并提示重读', async () => {
    const root = await show();
    api.getRequest.mockResolvedValueOnce({ data: [{ ...target, sourceVersion: 3 }] });
    await click(root, '新增抵扣');
    expect(content(root)).toContain('重新加载');
    expect(content(root)).not.toContain('保存草稿');
  });
  it('目标排序保留选择，被表头筛掉后立即失效，恢复筛选也不自动复选', async () => {
    const root = await show();
    api.getRequest.mockResolvedValueOnce({ data: [target, { ...target, targetId: '9007199254740993334', targetNumber: 'AR-002' }] });
    await click(root, '新增抵扣');
    const table = all(root).find((el) => el.type === 'table' && el.props['row-key'] === 'targetId')!.props;
    const radio = () => all(root).find((el) => el.type === 'a-radio')!.props;
    const save = () => all(root).find((el) => el.type === 'a-button' && content(el) === '保存草稿')!.props;
    radio().onChange();
    await settle();
    await click(root, '填入上限');
    const scope = Symbol();
    table['record-view'](scope, [...table['data-source']].reverse());
    await settle();
    expect(radio().checked).toBe(true);
    expect(save().disabled).toBe(false);
    table['record-view'](scope, [table['data-source'][1]]);
    await settle();
    expect(content(root)).toContain('请在上方选择单据');
    expect(save().disabled).toBe(true);
    await save().onClick();
    radio().onChange();
    table['record-view'](scope);
    await settle();
    expect(radio().checked).toBe(false);
    expect(save().disabled).toBe(true);
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('选目标单、超限拦截、取上限、提交双边版本及重读新单', async () => {
    const root = await show();
    api.getRequest.mockResolvedValueOnce({ data: [target] });
    await click(root, '新增抵扣');
    all(root)
      .find((el) => el.type === 'a-radio')!
      .props.onChange();
    await settle();
    all(root)
      .find((el) => el.props['aria-label'] === '本次金额')!
      .props['onUpdate:value']('12.35');
    await settle();
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('超出本次可用额度 12.34'));
    expect(api.postRequest).not.toHaveBeenCalled();
    await click(root, '填入上限');
    const saved = { ...row, id: '9007199254740993225', version: 0, sourceVersion: 1, targetVersion: 8,
      amount: '12.34', remark: '', remaining: '0.00' };
    api.postRequest.mockResolvedValueOnce({ data: saved.id });
    api.getRequest
      .mockResolvedValueOnce({ data: { ...posted, version: 1 } })
      .mockResolvedValueOnce({ data: { version: 1, remaining: '19.63', list: [row, saved] } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/finance/advance/matches', {
      sourceId: id,
      sourceVersion: 0,
      targetId: target.targetId,
      targetVersion: 7,
      amount: '12.34',
    });
    expect(content(root)).toContain('19.63');
    const matchPanel = () => all(root).filter((el) => el.type === 'panel' && el.props.open).at(-1)!.props;
    expect(matchPanel().title).toContain('修改抵扣');
    expect(matchPanel().draft).toMatchObject({ targetId: target.targetId, amount: saved.amount });
    expect(all(root).some((el) => el.type === 'a-radio')).toBe(false);
    all(root).find((el) => el.props['aria-label'] === '核销备注')!.props['onUpdate:value']('复核额度');
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: saved.id });
    api.getRequest
      .mockResolvedValueOnce({ data: { ...posted, version: 2 } })
      .mockResolvedValueOnce({ data: { version: 2, remaining: '19.63', list: [
        { ...saved, version: 1, targetVersion: 9, sourceVersion: 2, remark: '复核额度' },
      ] } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.putRequest).toHaveBeenCalledWith('/admin/finance/advance/matches', {
      id: saved.id, version: 0, sourceId: id, sourceVersion: 1, targetId: target.targetId, targetVersion: 8, remark: '复核额度',
    });
    expect(matchPanel().draft.remark).toBe('复核额度');
    expect(all(root).find((el) => el.type === 'a-button' && content(el) === '保存草稿')?.props.disabled).toBe(true);
  });
  it('保存后核销记录消失，保留子窗并阻止再占用', async () => {
    const root = await show();
    await click(root, '修改草稿');
    all(root).find((el) => el.props['aria-label'] === '核销备注')!.props['onUpdate:value']('补充');
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: row.id });
    api.getRequest
      .mockResolvedValueOnce({ data: { ...posted, version: 1 } })
      .mockResolvedValueOnce({ data: { version: 1, remaining: '19.63', list: [{ ...row, id: '9007199254740993255' }] } });
    await click(root, '保存草稿');
    expect(all(root).filter((el) => el.type === 'panel' && el.props.open)).toHaveLength(2);
    expect(all(root).some((el) => el.type === 'a-alert' && el.props.message?.includes('草稿已保存'))).toBe(true);
    expect(content(root)).not.toContain('保存草稿');
  });
  it('仅备注有修改权时支持清空，不回传金额', async () => {
    api.denied.add('write:financeAdvance.matchAmount');
    const root = await show();
    await click(root, '修改草稿');
    expect(content(root)).toContain('15.9');
    all(root)
      .find((el) => el.props['aria-label'] === '核销备注')!
      .props['onUpdate:value']('');
    await settle();
    api.putRequest.mockRejectedValueOnce({ data: { code: 10001 } });
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/finance/advance/matches', {
      id: row.id,
      version: 2,
      sourceId: id,
      sourceVersion: 0,
      targetId: target.targetId,
      targetVersion: 7,
      remark: '',
    });
  });
  it.each([
    ['DRAFT', '确认抵扣', 'confirm'],
    ['DRAFT', '作废草稿', 'void'],
    ['CONFIRMED', '撤回', 'withdraw'],
  ])('%s 选择一行后%s，提交最小状态请求', async (status, label, action) => {
    const root = await show('advance', { ...row, status });
    await click(root, label);
    api.postRequest.mockRejectedValueOnce({ data: { code: 10001 } });
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).toHaveBeenCalledWith('/admin/finance/advance/matches/transitions/' + action, { id: row.id, version: 2 });
  });
  it('目标仅反查来源，来源备注无权时隐藏，长主键不展示', async () => {
    api.denied.add('financeAdvance.matchRemark');
    const root = await show('receivableopening');
    expect(content(root)).toContain('预收款单');
    expect(content(root)).not.toMatch(/新增抵扣|确认抵扣|修改草稿|旧备注|900719925474/);
  });
  it.each([
    ['prepayment', '35.53', '抵扣', '12.34', '12.34'],
    ['payableexpense', '35.53', '转单', '0.00', '31.97'],
    ['payableexpense', '-35.53', '转单', '12.34', '12.34'],
  ] as const)('%s 合计 %s 选择应付对账单并按方向限制本次金额', async (kind, total, action, remaining, limit) => {
    const targetKind = 'payablestatement';
    const root = await show(kind, { ...row, sourceKind: kind, targetKind }, total);
    api.getRequest.mockResolvedValueOnce({ data: [{ ...target, targetKind, remaining }] });
    await click(root, '新增' + action);
    all(root)
      .find((el) => el.type === 'a-radio')!
      .props.onChange();
    await settle();
    await click(root, '填入上限');
    api.postRequest.mockRejectedValueOnce({ data: { code: 10001 } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/finance/' + kind + '/matches', {
      sourceId: id,
      sourceVersion: 0,
      targetId: target.targetId,
      targetVersion: 7,
      amount: limit,
    });
  });
});
describe('应付异常费用来源与凭证', () => {
  const expense = {
    ...record,
    partnerType: 'SUPPLIER',
    partnerId: '88',
    fabricPurchaseId: '999999999999999919',
    fabricPurchaseName: 'FP-123',
    imageFileId1: '999999999999999929',
    imageFile1: { id: '999999999999999929', fileName: '原凭据.png' },
  };
  async function start(doc: object = expense, copy = false) {
    api.getRequest.mockResolvedValueOnce({ data: doc });
    const form = mount('payableexpense');
    await form.editor.showModal(id, copy);
    await settle();
    all(form.root)
      .find((el) => el.type === 'a-tabs')!
      .props['onUpdate:activeKey']('evidence');
    await settle();
    return { ...form, field: (label: string) => all(form.root).find((el) => el.props['aria-label'] === label)?.props };
  }
  it('供应商切换采购来源，确认后显式清空原单，无权图片不渲染', async () => {
    api.denied.add('financePayableexpense.imageFileId2');
    const { root, field, panel } = await start();
    expect(field('面料采购单')?.params.financePartnerId).toBe('88');
    expect(field('外协加工单')).toBeUndefined();
    expect(all(root).filter((el) => el.type === 'upload')).toHaveLength(1);
    field('辅料采购单')!['onUpdate:value']('999999999999999949');
    expect(panel().draft.fabricPurchaseId).toBe(expense.fabricPurchaseId);
    api.confirm.mock.calls[0][0].onOk();
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      '/admin/finance/payableexpense',
      { id, version: 0, fabricPurchaseId: null, accessoryPurchaseId: '999999999999999949' },
      undefined
    );
  });
  it('切换加工厂后原采购字段也清空，入库候选带上游加工单和工厂', async () => {
    const { root, field } = await start();
    field('往来类型')!.onChange('FACTORY');
    api.confirm.mock.calls[0][0].onOk();
    await settle();
    field('往来对象')!['onUpdate:value']('56');
    await settle();
    field('外协加工单')!['onUpdate:value']('60');
    await settle();
    expect(field('外协入库单')?.params).toMatchObject({ financePartnerId: '56', financeProcessId: '60' });
    field('外协入库单')!['onUpdate:value']('65');
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest.mock.calls[0][1]).toEqual({
      id,
      version: 0,
      partnerType: 'FACTORY',
      partnerId: '56',
      fabricPurchaseId: null,
      processId: '60',
      processInId: '65',
    });
  });
  it('旧凭据回显、上传中阻止关闭和提交，替换后只传文件主键', async () => {
    const { root, editor } = await start();
    const preview = all(root).find((el) => el.type === 'preview')!.props;
    expect(preview['file-list']).toEqual([expense.imageFile1]);
    const url = '/admin/finance/payableexpense/imageFileId1/files/' + expense.imageFileId1;
    api.getRequest.mockResolvedValueOnce({ data: new Blob() });
    await preview['content-reader'](expense.imageFile1);
    expect(api.getRequest).toHaveBeenLastCalledWith(url, { documentId: id }, { responseType: 'blob' });
    await click(root, '下载');
    expect(api.getDownload).toHaveBeenLastCalledWith(url, { documentId: id, download: true });
    const upload = all(root).find((el) => el.type === 'upload')!.props;
    await upload['upload-handler']({ size: 10 * 1024 * 1024, name: '过大.jpg' });
    expect(api.postRequest).not.toHaveBeenCalled();
    let finish!: () => void;
    api.postRequest.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ data: { id: '987654321091234567', fileName: '新图.png', fileType: 'png', fileUrl: '不可提交' } });
        })
    );
    const pending = upload['upload-handler'](new File(['1'], '新图.png', { type: 'image/png' }));
    await settle();
    expect(api.postRequest).toHaveBeenCalledWith('/admin/finance/payableexpense/imageFileId1/uploads', expect.any(FormData), {
      params: { documentId: id },
    });
    expect(editor.busy).toBe(true);
    expect(await editor.requestClose()).toBe(false);
    finish();
    await pending;
    await settle();
    expect(all(root).find((el) => el.type === 'preview')!.props['file-list'][0].fileUrl).toBeUndefined();
    await click(root, '保存草稿');
    expect(api.putRequest.mock.calls[0][1]).toEqual({ id, version: 0, imageFileId1: '987654321091234567' });
  });
  it('有来源查看但无修改授权时更换对象保留原单', async () => {
    api.denied.add('write:financePayableexpense.fabricPurchaseId');
    const { field, panel } = await start();
    field('往来对象')!['onUpdate:value']('77');
    await settle();
    expect(panel().draft.partnerId).toBe('88');
    expect(panel().draft.fabricPurchaseId).toBe(expense.fabricPurchaseId);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('不可修改'));
  });
  it('复制新增只复制业务内容，凭据和来源重选', async () => {
    const { panel, root } = await start(expense, true);
    expect(panel().draft.partnerId).toBe('88');
    expect(panel().draft.fabricPurchaseId).toBeUndefined();
    expect(panel().draft.imageFileId1).toBeUndefined();
    expect(all(root).some((el) => el.type === 'preview')).toBe(false);
  });
});
describe('财务单据草稿', () => {
  it('分段运价按所选供应商试算，仅确认后填入空白行，单价失权不显示入口', async () => {
    const { editor, root, panel } = mount('payableexpense');
    await editor.showModal();
    await settle();
    const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
    field('往来对象')['onUpdate:value'](id);
    field('币种')['onUpdate:value']('31');
    await settle();
    await click(root, '匹配运费');
    const input = { supplierId: id, currencyId: '31', transportId: '81', depart: '甲', destination: '乙', qty: 3, date: '2026-12-29', unit: '箱' };
    for (const [key, value] of Object.entries({ 运输方式: '81', 出发地: '甲', 目的地: '乙', 计费数量: 3, 发运日期: input.date, 计价单位: '箱' }))
      field(key)['onUpdate:value'](value);
    await settle();
    const quote = { supplierId: id, transportId: '81', price: '0.335' };
    api.getRequest.mockResolvedValueOnce({ data: { ...quote, currencyId: '32', currencyName: 'USD · 美元' } });
    await click(root, '试算运费');
    expect(api.warning).toHaveBeenLastCalledWith('请核对报价币种与单据币种');
    expect(panel().draft.lines[0].amount).toBeUndefined();
    api.getRequest.mockResolvedValueOnce({ data: { ...quote, currencyId: '31', currencyName: 'CNY · 人民币' } });
    await click(root, '试算运费');
    expect(api.getRequest).toHaveBeenCalledWith('/admin/basic/freight/matches', input);
    expect(panel().draft.lines[0].amount).toBeUndefined();
    await click(root, '带入运费');
    expect(panel().draft.lines[0]).toMatchObject({ amount: '1.01', reason: '运费' });
    expect(field('币种').disabled).toBe(true);
    expect(field('往来对象').disabled).toBe(true);
    expect(api.postRequest).not.toHaveBeenCalled();
    api.denied.add('basicFreight.price');
    const denied = mount('payableexpense');
    await denied.editor.showModal();
    await settle();
    expect(content(denied.root)).not.toContain('匹配运费');
  });

  it('未标币种的旧报价需要人工确认，重新试算后清除确认', async () => {
    const { editor, root, panel } = mount('payableexpense');
    await editor.showModal();
    await settle();
    const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
    field('往来对象')['onUpdate:value'](id);
    field('币种')['onUpdate:value']('31');
    (field('币种').onOptionChange ?? field('币种')['onOption-change'])('31', 'CNY · 人民币');
    await settle();
    await click(root, '匹配运费');
    for (const [key, value] of Object.entries({ 运输方式: '81', 出发地: '甲', 目的地: '乙', 计费数量: 2, 发运日期: '2026-12-29', 计价单位: '箱' }))
      field(key)['onUpdate:value'](value);
    const quote = { data: { supplierId: id, transportId: '81', price: '10.56' } };
    api.getRequest.mockResolvedValueOnce(quote).mockResolvedValueOnce(quote);
    await settle();
    await click(root, '试算运费');
    const apply = () => all(root).find((el) => el.type === 'a-button' && content(el).trim() === '带入运费')!.props;
    expect(apply().disabled).toBe(true);
    expect(content(root)).toContain('CNY · 人民币');
    field('确认报价币种')['onUpdate:checked'](true);
    await settle();
    expect(apply().disabled).toBe(false);
    await click(root, '试算运费');
    expect(apply().disabled).toBe(true);
    field('确认报价币种')['onUpdate:checked'](true);
    await settle();
    await click(root, '带入运费');
    expect(panel().draft.lines[0].amount).toBe('21.12');
    expect(api.postRequest).not.toHaveBeenCalled();
  });

  it('应付异常费用支持减款，零金额与任一行缺少费用原因时均不提交', async () => {
    const { editor, root, panel } = mount('payableexpense');
    await editor.showModal();
    await settle();
    const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
    field('往来对象')['onUpdate:value'](id);
    field('币种')['onUpdate:value']('31');
    field('汇率')['onUpdate:value']('1');
    const lines = panel().draft.lines;
    Object.assign(lines[0], { subjectId: '201', amount: '6.83', reason: '补运费' });
    await click(root, '添加明细');
    Object.assign(lines[1], { subjectId: '202', amount: '0.00' });
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenLastCalledWith(expect.stringMatching(/第 2 行.*金额.*不能为零/));
    lines[1].amount = '-21.35';
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenLastCalledWith(expect.stringMatching(/第 2 行.*原因.*请填写/));
    expect(api.postRequest).not.toHaveBeenCalled();
    lines[1].reason = '退回多计费用';
    await settle();
    expect(content(root)).toContain('负数减少应付');
    expect(content(root)).toContain('-14.52');
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      '/admin/finance/payableexpense',
      expect.objectContaining({
        lines: [
          { subjectId: '201', amount: '6.83', reason: '补运费' },
          { subjectId: '202', amount: '-21.35', reason: '退回多计费用' },
        ],
      }),
      undefined
    );
  });
  it('销售多期预收沿用合同，按剩余额度校验并携带来源版本', async () => {
    const { editor, root, panel } = mount('advance');
    await editor.showModal(undefined, false, {
      id,
      version: 3,
      number: 'XS-001',
      customerId: '61',
      customerName: '示例客户',
      totalAmount: '100.001',
      reservedAmount: '70.05',
      remainingAmount: '29.95',
      installmentCount: 2,
      contractNo: '000174',
      closed: false,
      poolVersion: 6,
    });
    await settle();
    const draft = panel().draft;
    expect(draft.contractNo).toBe('000174');
    expect(draft.lines[0].amount).toBe('29.95');
    const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
    field('币种')['onUpdate:value']('31');
    field('收款账户')['onUpdate:value']('38');
    draft.lines[0].subjectId = '201';
    draft.lines[0].amount = '29.96';
    await settle();
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenLastCalledWith(expect.stringContaining('超出本次可用额度 29.95'));
    expect(api.postRequest).not.toHaveBeenCalled();
    draft.lines[0].amount = '29.95';
    await settle();
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(
      '/admin/finance/advance',
      expect.objectContaining({
        advanceSalesId: id,
        advanceSalesVersion: 3,
        advancePoolVersion: 6,
        contractNo: '000174',
        partnerId: '61',
        lines: [{ subjectId: '201', amount: '29.95' }],
      }),
      undefined
    );
    expect(api.postRequest.mock.calls[0][1]).not.toHaveProperty('advanceRemaining');
  });
  it('预收款负数仍需拦截', async () => {
    api.getRequest.mockResolvedValueOnce({ data: record });
    const { editor, root, panel } = mount('advance');
    await editor.showModal(id);
    await settle();
    panel().draft.lines[0].amount = '-21.35';
    await settle();
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenLastCalledWith(expect.stringMatching(/金额.*须大于零/));
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it.each(['payableopening', 'payableadjust', 'payableexpense', 'receivableopening', 'advance', 'receivableadjust'] as Kind[])(
    '%s 新增校验、按业务类型提交和金额精度',
    async (kind) => {
      const { editor, root, panel } = mount(kind);
      await editor.showModal();
      await settle();
      expect(editor.visible).toBe(true);
      await click(root, '保存草稿');
      expect(api.warning).toHaveBeenCalled();
      expect(api.postRequest).not.toHaveBeenCalled();
      const draft = panel().draft;
      const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
      field('往来对象')['onUpdate:value'](id);
      field('币种')['onUpdate:value']('31');
      field('汇率')['onUpdate:value']('1.005');
      if (kind === 'advance') field('收款账户')['onUpdate:value']('38');
      draft.lines[0].subjectId = '201';
      draft.lines[0].amount = '100.17';
      draft.lines[0].reason = '金额核对';
      await settle();
      expect(content(root)).toContain('100.67');
      const saved = { ...record, version: 3, partnerType: config(kind).payable ? 'SUPPLIER' : 'CUSTOMER', partnerId: id,
        lines: [{ ...record.lines[0], amount: '100.17', reason: '金额核对' }] };
      api.postRequest.mockResolvedValueOnce({ data: id });
      api.getRequest.mockResolvedValueOnce({ data: saved });
      await click(root, '保存草稿');
      expect(api.postRequest).toHaveBeenCalledWith(
        '/admin/finance/' + kind,
        expect.objectContaining({
          partnerId: id,
          partnerType: config(kind).payable ? 'SUPPLIER' : 'CUSTOMER',
          currencyId: '31',
          exchangeRate: '1.005',
          lines: [{ subjectId: '201', amount: '100.17', reason: '金额核对' }],
        }),
        undefined
      );
      expect(editor.visible).toBe(true);
      expect(api.getRequest).toHaveBeenLastCalledWith('/admin/finance/' + kind + '/' + id);
      expect(panel().draft).toMatchObject(saved);
      expect(panel().dirty).toBe(false);
      expect(all(root).find((el) => el.type === 'a-button' && content(el) === '保存草稿')?.props.disabled).toBe(true);
    }
  );
  it('更新只传差异和稳定行键，拒绝清空必填项', async () => {
    api.getRequest.mockResolvedValueOnce({ data: record });
    const { editor, panel, root } = mount('advance');
    await editor.showModal(id);
    await settle();
    const draft = panel().draft;
    draft.lines[0].amount = '0';
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).not.toHaveBeenCalled();
    draft.lines[0].amount = '77.50';
    all(root)
      .find((el) => el.props['aria-label'] === '收款参考号')!
      .props['onUpdate:value']('');
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      '/admin/finance/advance',
      { id, version: 0, receiptNo: null, lines: [{ id: record.lines[0].id, amount: '77.5' }] },
      undefined
    );
  });
  it('只改明细动态列保留原始行键，不回传无修改权的列', async () => {
    api.getRequest.mockResolvedValueOnce({
      data: { ...record, lines: [{ ...record.lines[0], rowExtensions: { finance_note: ['未核销'], finance_private: ['X'] } }] },
    });
    const { editor, root, panel } = mount('advance');
    await editor.showModal(id);
    await settle();
    panel().draft.lines[0].rowExtensions = { finance_note: ['已核销'], finance_private: ['Y'] };
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      '/admin/finance/advance',
      { id, version: 0, lines: [{ id: record.lines[0].id, rowExtensions: { finance_note: ['已核销'] } }] },
      undefined
    );
  });
  it('隐藏金额时锁定凭证科目，仍可按授权修改原因', async () => {
    api.denied.add('financeAdvance.amount');
    api.getRequest.mockResolvedValueOnce({
      data: { ...record, lines: [{ id: record.lines[0].id, subjectId: '201', subjectName: '应收', reason: '旧原因' }] },
    });
    const { editor, root, panel } = mount('advance');
    await editor.showModal(id);
    await settle();
    expect(content(root)).toContain('更换科目需要金额查看权限');
    expect(all(root).some((el) => el.props['aria-label'] === '凭证科目')).toBe(false);
    panel().draft.lines[0].subjectId = '999';
    panel().draft.lines[0].reason = '补充说明';
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      '/admin/finance/advance',
      { id, version: 0, lines: [{ id: record.lines[0].id, reason: '补充说明' }] },
      undefined
    );
  });
  it('只修改汇率时也阻止本币合计四舍五入为零', async () => {
    api.getRequest.mockResolvedValueOnce({ data: record });
    const { editor, root } = mount('advance');
    await editor.showModal(id);
    await settle();
    all(root)
      .find((el) => el.props['aria-label'] === '汇率')!
      .props['onUpdate:value']('0.000001');
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('折算本币后金额为零'));
    expect(editor.visible).toBe(true);
  });
  it('复制为新单时不带旧单号、收款参考号和明细主键', async () => {
    api.getRequest.mockResolvedValueOnce({ data: record });
    const { editor, panel, root } = mount('advance');
    await editor.showModal(id, true);
    await settle();
    expect(panel().draft.receiptNo).toBeUndefined();
    expect(panel().draft.lines[0].id).toBeUndefined();
    const saved = { ...record, id: '9007199254740993211', version: 3, number: 'R1002', receiptNo: null,
      lines: [{ ...record.lines[0], id: '9007199254740993213' }] };
    api.postRequest.mockResolvedValueOnce({ data: saved.id });
    api.getRequest.mockResolvedValueOnce({ data: saved });
    const tabs = () => all(root).find((el) => el.type === 'a-tabs')!.props;
    tabs()['onUpdate:activeKey']('remark');
    await settle();
    await click(root, '保存草稿');
    const body = api.postRequest.mock.calls[0][1];
    expect(body).not.toHaveProperty('number');
    expect(body).not.toHaveProperty('id');
    expect(body).not.toHaveProperty('receiptNo');
    expect(body.lines[0].amount).toBe('35.53');
    expect(panel().draft).toMatchObject(saved);
    expect(panel().dirty).toBe(false);
    expect(panel().draft.receiptNo).toBeNull();
    expect(tabs()['active-key'] ?? tabs().activeKey).toBe('remark');
    panel().draft.lines[0].amount = '37';
    api.putRequest.mockResolvedValueOnce({ data: saved.id });
    api.getRequest.mockResolvedValueOnce({ data: { ...saved, version: 4, status: 'APPROVED' } });
    await settle();
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.putRequest).toHaveBeenCalledWith('/admin/finance/advance', {
      id: saved.id, version: 3, lines: [{ id: saved.lines[0].id, amount: '37' }],
    }, undefined);
    expect(panel().draft.version).toBe(4);
    expect(editor.visible).toBe(true);
    expect(content(root)).not.toContain('保存草稿');
  });
  it('成功但未返回主键不猜测新单，保留窗口提示且不得重复保存', async () => {
    api.getRequest.mockResolvedValueOnce({ data: record });
    api.postRequest.mockResolvedValueOnce({ data: undefined });
    const { editor, root } = mount('advance');
    await editor.showModal(id, true);
    await settle();
    await click(root, '保存草稿');
    expect(editor.visible).toBe(true);
    expect(api.getRequest).toHaveBeenCalledTimes(1);
    expect(all(root).some((el) => el.type === 'a-alert' && el.props.message?.includes('已保存草稿'))).toBe(true);
    expect(content(root)).not.toContain('保存草稿');
  });
  it('已过账没有保存或反审核入口，冲销单独授权', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'POSTED' } });
    const { editor, root } = mount('advance');
    await editor.showModal(id);
    await settle();
    expect(content(root)).not.toMatch(/保存草稿|反审核|添加明细/);
    expect(content(root)).toContain('冲销');
    await click(root, '冲销');
    api.denied.add('finance:advance:reverse');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('缺少必填来源权限时拒绝新建，不发写请求', async () => {
    api.denied.add('supplySubject.name');
    const { editor } = mount('advance');
    await editor.showModal();
    expect(editor.visible).toBe(false);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('凭证科目'));
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('结果不明后留窗提醒核对，禁止连点及后续盲目重提', async () => {
    api.getRequest.mockResolvedValueOnce({ data: record });
    api.putRequest.mockRejectedValueOnce({ data: { code: 30004 } });
    const { editor, root, panel } = mount('advance');
    await editor.showModal(id);
    await settle();
    panel().draft.lines[0].amount = '12';
    await settle();
    const save = all(root).find((el) => el.props.onClick && content(el).trim() === '保存草稿')!.props.onClick;
    await Promise.all([save(), save()]);
    expect(api.putRequest).toHaveBeenCalledTimes(1);
    expect(editor.visible).toBe(true);
    await settle();
    expect(content(root)).not.toContain('保存草稿');
    await save();
    expect(api.putRequest).toHaveBeenCalledTimes(1);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('请求结果未知'));
  });
});

describe('对账与收付核销明细', () => {
  const origin = {
    sourceType: 'receivablestatement',
    sourceId: '9007199254740993195',
    sourceVersion: 0,
    sourceLabel: 'SO-西湖',
    sourceAmount: '199.83',
    sourceRemaining: '187.52',
  };
  async function signedSources() {
    const context = mount('receivablestatement');
    const { editor, root, panel } = context;
    await editor.showModal();
    await settle();
    const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
    field('往来对象')['onUpdate:value'](record.partnerId);
    field('币种')['onUpdate:value'](record.currencyId);
    field('汇率')['onUpdate:value'](record.exchangeRate);
    await settle();
    const sale = { ...origin, sourceType: 'SALE', subjectId: '201', amount: '15.34', sourceAmount: '15.34', sourceRemaining: '15.34' };
    const credit = { ...sale, sourceType: 'SALE_RETURN', sourceLabel: 'RET#1', amount: '-15.34', sourceAmount: '-15.34', sourceRemaining: '-15.34' };
    panel().draft.lines.push({ ...credit }, { ...sale });
    await settle();
    const first = { ...record, lines: [{ ...sale, id: '2016' }] };
    const last = { ...record, id: '9007199254740993193', lines: [{ ...credit, id: '2017' }] };
    return { ...context, first, last };
  }
  it('出库和退货等额时合单仍拒绝，按来源分成两张非零草稿可分别核对', async () => {
    const { root, first, last, panel } = await signedSources();
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('合计不能为零'));
    expect(api.postRequest).not.toHaveBeenCalled();
    api.postRequest.mockResolvedValueOnce({ data: [first.id, last.id] });
    api.getRequest.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: last });
    await click(root, '批量组单');
    await api.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.postRequest.mock.calls[0][1].lines).toMatchObject([
      { sourceId: origin.sourceId, sourceType: 'SALE_RETURN', amount: '-15.34' },
      { sourceId: origin.sourceId, sourceType: 'SALE', amount: '15.34' },
    ]);
    expect(api.getRequest).toHaveBeenCalledTimes(2);
    expect(api.success).toHaveBeenCalledWith('已保存 2 张草稿，当前为首张');
    expect(panel().draft).toMatchObject(first);
  });
  it.each(['read', 'repeat', 'amount', 'scope', 'version', 'sourceVersion', 'lineId'] as const)('组单中末张回读异常 %s 停止重复新建', async (mode) => {
    const { root, first, last, editor } = await signedSources();
    api.postRequest.mockResolvedValueOnce({ data: [first.id, last.id] });
    api.getRequest.mockResolvedValueOnce({ data: first }).mockImplementationOnce(async () => {
      if (mode === 'read') throw new Error('模拟退货回读失败');
      if (mode === 'repeat') return { data: { ...first, id: last.id } };
      if (mode === 'amount') last.lines[0].amount = '15.34';
      if (mode === 'version') last.version = -1;
      if (mode === 'sourceVersion') last.lines[0].sourceVersion++;
      if (mode === 'lineId') last.lines[0].id = first.lines[0].id;
      if (mode === 'scope') {
        api.denied.add('stockSalereturn.sourceLineId');
        revision.value++;
        await settle();
      }
      return { data: last };
    });
    await click(root, '批量组单');
    await api.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.success).not.toHaveBeenCalled();
    expect(content(root)).not.toContain('批量组单');
    if (mode === 'scope') expect(editor.visible).toBe(false);
    else expect(all(root).some(el => String(el.props.message).includes('勿重复提交'))).toBe(true);
  });
  it('重复来源、确认时换行和拆单后某张折算为零均不得写入', async () => {
    const { root, panel } = await signedSources();
    await click(root, '批量组单');
    const confirm = api.confirm.mock.calls[0][0];
    panel().draft.lines[1] = { ...panel().draft.lines[0] };
    await confirm.onOk();
    confirm.afterClose();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('已变化'));
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('只能选择一次'));
    panel().draft.lines[1].sourceId = '99';
    all(root).find(el => el.props['aria-label'] === '汇率')!.props['onUpdate:value']('0.000001');
    await settle();
    await click(root, '批量组单');
    await api.confirm.mock.calls[1][0].onOk();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('本行单独折算'));
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it.each([true, false])('批量组单回填首张草稿，仅在返回完整主键时继续编辑 %s', async (complete) => {
    const kind = 'receivablestatement';
    const sourceType = config(kind).originTypes[0];
    const { editor, root, panel } = mount(kind);
    await editor.showModal();
    await settle();
    const line = { ...origin, sourceType, sourceRemaining: origin.sourceAmount, amount: origin.sourceAmount, subjectId: '201' };
    const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
    field('往来对象')['onUpdate:value'](record.partnerId);
    field('币种')['onUpdate:value'](record.currencyId);
    field('汇率')['onUpdate:value'](record.exchangeRate);
    await settle();
    const origins = [line, { ...line, sourceId: '9007199254740993197', sourceLabel: 'SO-运河' }];
    api.getRequest.mockResolvedValueOnce({ data: origins });
    await click(root, '选择来源');
    const picker = all(root).filter((el) => el.type === 'table').at(-1)!.props;
    picker.rowSelection.onChange(origins.map((row) => sourceType + ':' + row.sourceId));
    await settle();
    await click(root, '带入 2 条');
    panel().draft.lines[0].subjectId = '201';
    panel().draft.lines[1].subjectId = '201';
    const first = { ...record, number: 'AR-1007', lines: [{ ...line, id: record.lines[0].id }] };
    api.postRequest.mockResolvedValueOnce({ data: complete ? [first.id, '9007199254740993193'] : [first.id] });
    if (complete) api.getRequest.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: {
      ...first, id: '9007199254740993193', lines: [{ ...origins[1], id: '9007199254740993194' }],
    } });
    await settle();
    await click(root, '批量组单');
    const confirm = api.confirm.mock.calls[0][0];
    await confirm.onOk();
    confirm.afterClose();
    await settle();
    expect(api.postRequest).toHaveBeenCalledWith('/admin/finance/receivablestatement/reviews/group', expect.objectContaining({
      lines: [expect.objectContaining({ sourceId: line.sourceId }), expect.objectContaining({ sourceId: '9007199254740993197' })],
    }));
    expect(editor.visible).toBe(true);
    expect(content(root)).not.toContain('批量组单');
    if (complete) {
      expect(api.getRequest).toHaveBeenCalledWith('/admin/finance/receivablestatement/' + first.id);
      expect(panel().draft).toMatchObject(first);
      expect(panel().dirty).toBe(false);
      all(root).find((el) => el.type === 'a-tabs')!.props['onUpdate:activeKey']('remark');
      await settle();
      field('备注')['onUpdate:value']('只改首张');
      await settle();
      api.putRequest.mockResolvedValueOnce({ data: first.id });
      api.getRequest.mockResolvedValueOnce({ data: { ...first, version: 2, remark: '只改首张' } });
      await click(root, '保存草稿');
      expect(api.putRequest).toHaveBeenCalledTimes(1);
      expect(panel().draft).toMatchObject({ id: first.id, version: 2, remark: '只改首张' });
    } else {
      expect(api.getRequest).toHaveBeenCalledTimes(1);
      expect(content(root)).not.toContain('保存草稿');
      expect(all(root).some((el) => String(el.props.message).includes('逐张核对未完成'))).toBe(true);
      expect(api.success).not.toHaveBeenCalled();
    }
    expect(api.postRequest).toHaveBeenCalledTimes(1);
  });
  it.each(['receivablestatement', 'payablestatement', 'receipt', 'payout', 'prepayment'] as const)(
    '%s 从实际选择器带入，保留金额与来源版本，禁止回传只读列',
    async (kind) => {
      const meta = config(kind);
      const sourceType = meta.originTypes[0];
      const { editor, root, panel } = mount(kind);
      await editor.showModal();
      await settle();
      expect(panel().draft.lines).toEqual([]);
      expect(content(root)).not.toContain('添加明细');
      const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
      field('往来对象')['onUpdate:value'](id);
      field('币种')['onUpdate:value']('31');
      field('汇率')['onUpdate:value']('1');
      if (meta.account) field(meta.fieldTitles.accountId)['onUpdate:value']('38');
      await settle();
      api.getRequest.mockResolvedValueOnce({ data: [{ ...origin, sourceType, sourceRemaining: meta.statement ? origin.sourceAmount : origin.sourceRemaining }] });
      await click(root, '选择来源');
      await settle();
      expect(api.getRequest).toHaveBeenCalledWith(
        '/admin/finance/' + kind + '/origins',
        expect.objectContaining({ partnerId: id, currencyId: '31', sourceType })
      );
      const pickerTable = all(root)
        .filter((el) => el.type === 'table')
        .at(-1)!.props;
      pickerTable.rowSelection.onChange([sourceType + ':' + origin.sourceId]);
      await settle();
      await click(root, '带入 1 条');
      await settle();
      expect(content(root)).toContain('SO-西湖');
      expect(content(root)).not.toContain(origin.sourceId);
      expect(field('往来对象').disabled).toBe(true);
      expect(field('币种').disabled).toBe(true);
      expect(panel().draft.lines).toHaveLength(1);
      const first = panel().draft.lines[0];
      expect(first.amount).toBe(meta.statement ? origin.sourceAmount : origin.sourceRemaining);
      first.subjectId = '201';
      if (meta.account) {
        first.amount = '187.53';
        await click(root, '保存草稿');
        expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('超过可用金额'));
        expect(api.postRequest).not.toHaveBeenCalled();
        first.amount = '88.02';
      }
      await click(root, '保存草稿');
      expect(api.postRequest).toHaveBeenCalledWith(
        '/admin/finance/' + kind,
        expect.objectContaining({
          partnerId: id,
          currencyId: '31',
          lines: [{ sourceId: origin.sourceId, sourceType, sourceVersion: 0, amount: meta.statement ? '199.83' : '88.02', subjectId: '201' }],
        }),
        undefined
      );
    }
  );
  it('来源仅带入仍可见的勾选，勾选全部被筛掉后不改用高亮行，双击不误带其他勾选', async () => {
    const { editor, root, panel } = mount('receipt');
    await editor.showModal();
    await settle();
    const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
    field('往来对象')['onUpdate:value'](id);
    field('币种')['onUpdate:value']('31');
    await settle();
    const sourceType = config('receipt').originTypes[0];
    api.getRequest.mockResolvedValueOnce({
      data: [{ ...origin, sourceType }, { ...origin, sourceType, sourceId: '9007199254740993196', sourceLabel: 'SO-东湖' }],
    });
    await click(root, '选择来源');
    const table = all(root).filter((el) => el.type === 'table').at(-1)!.props;
    const [first, second] = table['data-source'];
    const keys = [first, second].map(table['row-key']);
    const scope = Symbol();
    table.customRow(second).onClick({ detail: 1 });
    table.rowSelection.onChange([keys[0]]);
    await settle();
    table.customRow(second).onDblclick({});
    await settle();
    expect(panel().draft.lines).toEqual([]);
    table.recordView(scope, [second]);
    await settle();
    const fallback = all(root).find((el) => el.type === 'a-button' && content(el) === '带入当前行')!.props;
    expect(fallback.disabled).toBe(true);
    fallback.onClick();
    expect(panel().draft.lines).toEqual([]);
    table.recordView(scope);
    await settle();
    expect(table.rowSelection.selectedRowKeys).toEqual([]);
    table.rowSelection.onChange(keys);
    table.recordView(scope, [second]);
    await settle();
    await click(root, '带入 1 条');
    expect(panel().draft.lines).toHaveLength(1);
    expect(panel().draft.lines[0].sourceId).toBe(second.sourceId);
  });
  it('预付款切换为加工厂后只选有权查看的加工来源，保留原币可用金额', async () => {
    api.denied.add('cooperationProcess.extraFee');
    const { editor, root, panel } = mount('prepayment');
    await editor.showModal();
    await settle();
    const field = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
    field('往来对象')['onUpdate:value']('100');
    field('往来类型').onChange('FACTORY');
    await settle();
    expect(panel().draft.partnerId).toBeUndefined();
    field('往来对象')['onUpdate:value']('201');
    field('币种')['onUpdate:value']('31');
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: [{ ...origin, sourceType: 'MATERIAL' }] });
    await click(root, '选择来源');
    await settle();
    expect(field('来源类型').options).toEqual([{ value: 'MATERIAL', label: '物料加工单' }]);
    expect(content(root)).toContain('仅用本位币');
    expect(api.getRequest).toHaveBeenCalledWith('/admin/finance/prepayment/origins', {
      partnerType: 'FACTORY',
      partnerId: '201',
      currencyId: '31',
      sourceType: 'MATERIAL',
      keyword: '',
    });
    const table = all(root)
      .filter((el) => el.type === 'table')
      .at(-1)!.props;
    table.rowSelection.onChange(['MATERIAL:' + origin.sourceId]);
    await settle();
    await click(root, '带入 1 条');
    expect(panel().draft.lines[0]).toMatchObject({ sourceType: 'MATERIAL', amount: '187.52' });
  });
  it('复制新增不带原单占用、参考号和来源明细', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { ...record, lines: [{ ...record.lines[0], ...origin }] } });
    const { editor, panel } = mount('receipt');
    await editor.showModal(id, true);
    await settle();
    expect(panel().draft.lines).toEqual([]);
    expect(panel().draft.receiptNo).toBeUndefined();
    expect(panel().draft.partnerId).toBe(record.partnerId);
  });
  it('撤销选源授权后只读查看，不能保存原草稿', async () => {
    api.denied.add('finance:receipt:source');
    api.getRequest.mockResolvedValueOnce({ data: { ...record, lines: [{ ...record.lines[0], ...origin }] } });
    const { editor, root } = mount('receipt');
    await editor.showModal(id);
    await settle();
    expect(content(root)).toContain('SO-西湖');
    expect(content(root)).not.toContain('保存草稿');
    expect(content(root)).not.toContain('选择来源');
  });
});
