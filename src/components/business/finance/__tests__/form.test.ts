import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import Form from '/@/components/business/finance/form.vue';
import type { Kind } from '/@/api/business/finance/finance-api';
import { config } from '/@/api/business/finance/finance-model';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  warning: vi.fn(),
  confirm: vi.fn(),

  denied: new Set<string>(),
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, success: vi.fn(), info: vi.fn() }, Modal: { confirm: api.confirm } }));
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
renderVue(Form, '../form.vue');

const cleanups: (() => void)[] = [];
function mount(kind: Kind) {
  const app = renderer.createApp(Form, { kind });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-button',
    'a-space',
    'a-tag',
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
            h(tag, attrs, slots.default?.()),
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
describe('财务单据草稿', () => {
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
      expect(editor.visible).toBe(false);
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
    await click(root, '保存草稿');
    const body = api.postRequest.mock.calls[0][1];
    expect(body).not.toHaveProperty('number');
    expect(body).not.toHaveProperty('id');
    expect(body).not.toHaveProperty('receiptNo');
    expect(body.lines[0].amount).toBe('35.53');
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
  it('结果不明后关闭草稿并刷新，禁止连点', async () => {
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
    expect(editor.visible).toBe(false);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('请求结果未知'));
  });
});
