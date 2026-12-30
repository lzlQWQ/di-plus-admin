import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Form from '../form.vue';

const api = vi.hoisted(() => ({ detail: vi.fn(), page: vi.fn(), subjects: vi.fn(), save: vi.fn() }));
const access = reactive({ version: 0, denied: new Set<string>() });
// 这里用内存渲染器核对按钮和提交数据，折叠指令的 DOM 操作由浏览器验证。
vi.mock('vue', async (load) => ({ ...(await load<typeof import('vue')>()), vShow: {} }));
vi.mock('/@/api/business/finance/accounting/accounting-api', () => ({ accountingApi: api }));
vi.mock('/@/api/business/finance/finance-api', () => ({ financeApi: vi.fn() }));
vi.mock('/@/api/business/cost/share/share-api', () => ({ costShareApi: {} }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    get permissionVersion() {
      return access.version;
    },
    hasPermission: (key: string) => !access.denied.has(key),
    canViewField: (resource: string, key: string) => !access.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !access.denied.has('write:' + resource + '.' + key),
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    ready: { value: true },
    dirty: { value: false },
    load: vi.fn(),
    validate: () => true,
    attach: (data: object) => data,
  }),
}));
vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  useRowColumns: () => ({ columns: () => [], missing: vi.fn(), prepare: vi.fn() }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup(_, { slots, attrs }) {
      return () => h('table', {}, (attrs['data-source'] as object[]).flatMap((record) =>
        (attrs.columns as object[]).map((column) => slots.bodyCell?.({ column, record }))));
    },
  }),
}));

const voucher = {
  id: '9007199254740993123', version: 0, status: 'DRAFT', bookLocked: false, bookId: '11', bookName: '甲账套',
  remark: '原摘要', date: '2026-12-30', externalNo: 'EXT-01',
  lines: [{ id: '21', subjectId: '5', debit: '45.20', memo: '原借方' }, { id: '22', subjectId: '7', credit: '45.20' }],
};
const target = { id: '9007199254740993124', version: 0, name: '乙账套', number: 'BK-02' };
function mount() {
  const root = node('root');
  const app = renderer.createApp(Form, { kind: 'voucher' });
  for (const tag of [
    'a-form', 'a-form-item', 'a-button', 'a-spin', 'a-space', 'a-tag', 'a-tree-select', 'a-date-picker', 'a-pagination', 'a-typography-text',
    'a-select-option', 'a-select', 'a-alert',
  ]) {
    app.component(tag, container(tag));
  }
  app.component('a-input', defineComponent({
    setup: (_, { attrs, slots }) => () => h('input', attrs, [slots.suffix?.()]),
  }));
  const editor = app.mount(root) as InstanceType<typeof Form>;
  cleanups.push(() => app.unmount());
  const panel = () => all(root).find((el) => el.type === 'record-panel')?.props;
  const book = () => all(root).find((el) => el.props.label === '账套');
  return { editor, root, panel, book };
}
const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));
beforeEach(() => {
  access.denied.clear();
  api.detail.mockResolvedValue({ data: voucher });
  api.page.mockResolvedValue({ data: { list: [target], total: 1 } });
  api.subjects.mockResolvedValue({ data: [] });
  api.save.mockResolvedValue({ data: voucher.id });
});

describe('凭证详情与账套选择', () => {
  it('加载期间只显示进度，失败关闭后可重开，权限变化时丢弃迟到详情', async () => {
    const { editor, root, panel } = mount();
    let fail!: () => void;
    api.detail.mockImplementationOnce(() => new Promise((_, reject) => { fail = () => reject(new Error('offline')); }));
    const task = editor.showModal('update', voucher.id);
    await settle();
    expect(content(root)).toContain('正在加载记账凭证');
    expect(content(root)).not.toContain('保存');
    expect(all(root).find((el) => el.type === 'input')).toBeUndefined();
    fail();
    await task;
    await settle();
    expect(panel()).toBeUndefined();
    expect(editor.busy).toBe(false);
    const retry = editor.showModal('update', voucher.id);
    access.version++;
    await retry;
    await settle();
    expect(panel()).toBeUndefined();
    await editor.showModal('update', voucher.id);
    await settle();
    expect(panel()?.dirty).toBe(false);
  });
  it('换账套保留日期、摘要及分录，只提交有权限的差异，不重传外来号', async () => {
    const { editor, root, panel, book } = mount();
    await editor.showModal('update', voucher.id);
    await settle();
    expect(book()?.props.extra).toContain('作废');
    const draft = panel()!.draft;
    draft.remark = '换账说明';
    draft.lines[0].memo = '修订借方';
    await click(root, '选择');
    expect(api.page).toHaveBeenCalledWith('book', expect.objectContaining({ status: 'ENABLED' }));
    await click(root, '选用');
    expect(draft).toMatchObject({ bookId: target.id, date: voucher.date, externalNo: voucher.externalNo, remark: '换账说明' });
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith('voucher', 'update', {
      id: voucher.id, version: voucher.version, bookId: target.id, remark: '换账说明', lines: [{ id: '21', memo: '修订借方' }, { id: '22' }],
    });
  });
  it('无外来号或账套编号查看权也可按名称换账套，不回传只读字段', async () => {
    access.denied.add('financeVoucher.externalNo').add('financeBook.number').add('write:financeVoucher.remark');
    api.detail.mockResolvedValueOnce({ data: { ...voucher, externalNo: undefined } });
    api.page.mockResolvedValueOnce({ data: { list: [{ ...target, number: undefined }], total: 1 } });
    const { editor, root, panel, book } = mount();
    await editor.showModal('update', voucher.id);
    await settle();
    expect(book()?.props.extra).toBeUndefined();
    expect(all(root).find((el) => el.props.label === '外来凭证号')).toBeUndefined();
    await click(root, '选择');
    await click(root, '选用');
    panel()!.draft.remark = '未授权的改动';
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith('voucher', 'update', { id: voucher.id, version: 0, bookId: target.id });
  });
  it('换回原账套后不提交无差异的请求，撤回权限后不得继续选用', async () => {
    api.page.mockResolvedValue({ data: { list: [target, { id: '11', version: 0, number: 'BK-01', name: '甲账套' }], total: 2 } });
    const { editor, root, panel } = mount();
    await editor.showModal('update', voucher.id);
    await settle();
    await click(root, '选择');
    await click(root, '选用');
    expect(panel()!.dirty).toBe(true);
    await click(root, '选择');
    const options = all(root).filter((el) => el.type === 'a-button' && content(el) === '选用');
    options[1].props.onClick();
    await settle();
    expect(panel()!.dirty).toBe(false);
    expect(panel()!.draft.bookId).toBe('11');
    await click(root, '选择');
    access.denied.add('write:financeVoucher.bookId');
    await settle();
    await click(root, '选用');
    expect(panel()!.draft.bookId).toBe('11');
    expect(api.save).not.toHaveBeenCalled();
  });
  it.each(['finance:book:query', 'financeBook.name', 'financeBook.status', 'write:financeVoucher.bookId', 'finance:voucher:update'])(
    '缺少 %s 时不能选择账套，也不发候选请求',
    async (key) => {
      access.denied.add(key);
      const { editor, root } = mount();
      await editor.showModal('update', voucher.id);
      await settle();
      expect(content(root)).not.toContain('选择');
      expect(api.page).not.toHaveBeenCalled();
    }
  );
});
