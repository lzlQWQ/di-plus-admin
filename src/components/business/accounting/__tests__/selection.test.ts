import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
import Form from '../form.vue';

const api = vi.hoisted(() => ({
  detail: vi.fn(), page: vi.fn(), subjects: vi.fn(), save: vi.fn(), finance: vi.fn(), cost: vi.fn(), error: vi.fn(),
}));
const access = reactive({ version: 0, denied: new Set<string>() });
// 这里用内存渲染器核对按钮和提交数据，折叠指令的 DOM 操作由浏览器验证。
vi.mock('vue', async (load) => ({ ...(await load<typeof import('vue')>()), vShow: {} }));
vi.mock('/@/api/business/finance/accounting/accounting-api', () => ({ accountingApi: api }));
vi.mock('/@/api/business/finance/finance-api', () => ({
  expenseImages: [], expenseLinks: [], financeApi: () => ({ page: api.finance }),
}));
vi.mock('/@/api/business/cooperation/cooperation-api', () => ({ canView: vi.fn() }));
vi.mock('/@/api/business/cost/share/share-api', () => ({ costShareApi: { page: api.cost } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('ant-design-vue', () => ({
  message: { warning: vi.fn(), success: vi.fn() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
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
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const voucher = {
  id: '9007199254740993123', version: 0, status: 'DRAFT', bookLocked: false, bookId: '11', bookName: '甲账套',
  remark: '原摘要', date: '2026-12-30', externalNo: 'EXT-01',
  lines: [{ id: '21', subjectId: '5', debit: '45.20', memo: '原借方' }, { id: '22', subjectId: '7', credit: '45.20' }],
};
const target = { id: '9007199254740993124', version: 0, name: '乙账套', number: 'BK-02' };
const template = { id: '9007199254740993125', version: 2, name: '收款模板', number: 'TMP-01', sourceType: 'receipt' };
const source = { id: '9007199254740993126', version: 9, number: 'RE-01', date: '2026-12-30', baseAmount: '213.10' };
const another = { ...source, id: '9007199254740993127', number: 'RE-财务' };
function mount(kind: 'voucher' | 'book' | 'template' = 'voucher') {
  const root = node('root');
  const app = renderer.createApp(Form, { kind });
  for (const tag of [
    'a-form', 'a-form-item', 'a-button', 'a-spin', 'a-space', 'a-tag', 'a-tree-select', 'a-date-picker', 'a-pagination', 'a-typography-text',
    'a-select-option', 'a-select', 'a-alert', 'a-row',
  ]) {
    app.component(tag, container(tag));
  }
  app.component('a-input', defineComponent({
    setup: (_, { attrs, slots }) => () => h('input', attrs, [slots.suffix?.()]),
  }));
  // 仅替换 Ant 外壳，表头过滤、排序和服务端模式沿用真实 RecordTable。
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup(_, { slots, attrs }) {
      return () => {
        const columns = attrs.columns as object[];
        return h('table', attrs, [
          ...columns.map(column => slots.headerCell?.({ column })),
          ...(attrs.dataSource as object[]).flatMap(record => columns.map(column => slots.bodyCell?.({ column, record }))),
        ]);
      };
    },
  }));
  const editor = app.mount(root) as InstanceType<typeof Form>;
  cleanups.push(() => app.unmount());
  const panel = () => all(root).find((el) => el.type === 'record-panel')?.props;
  const book = () => all(root).find((el) => el.props.label === '账套');
  const picker = () => all(root).filter(el => el.type === 'record-panel')[1];
  const find = (type: string) => all(picker()).find(el => el.type === type)!.props;
  const header = (field: string) => all(picker()).find(el => el.type === 'header' && el.props.field === field)?.props;
  return { editor, root, panel, book, picker, find, header };
}
const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));
beforeEach(() => {
  vi.clearAllMocks();
  access.denied.clear();
  api.detail.mockResolvedValue({ data: voucher });
  api.page.mockResolvedValue({ data: { list: [target], total: 1 } });
  api.subjects.mockResolvedValue({ data: [] });
  api.finance.mockResolvedValue({ data: { list: [source], total: PAGE_SIZE + 1 } });
  api.cost.mockResolvedValue({ data: { list: [{ ...source, amount: '215.45' }], total: PAGE_SIZE + 1 } });
  api.save.mockResolvedValue({ data: voucher.id });
});

async function generate(sourceType = 'receipt') {
  const page = mount();
  api.page.mockResolvedValueOnce({ data: { list: [{ ...template, sourceType }], total: 1 } });
  await page.editor.showModal('generate');
  await settle();
  await click(page.root, '选择');
  await click(page.picker(), '选用');
  return page;
}

describe('凭证详情与账套选择', () => {
  it.each(['book', 'template'] as const)('%s 仅有新增权时保存后显示新编号，留在原记录只读', async (kind) => {
    access.denied.add('finance:' + kind + ':update');
    const { editor, root, panel } = mount(kind);
    const fields = kind === 'book'
      ? { name: '新增账套' }
      : { name: '新增模板', bookId: target.id, sourceType: 'receipt', debitId: '5', creditId: '7' };
    const saved = { ...fields, id: template.id, version: 1, status: 'DISABLED', number: 'NEW-01' };
    api.save.mockResolvedValueOnce({ data: saved.id });
    api.detail.mockResolvedValueOnce({ data: saved });
    await editor.showModal('add');
    await settle();
    Object.assign(panel()!.draft, fields);
    await settle();
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith(kind, 'add', expect.objectContaining(fields));
    expect(api.detail).toHaveBeenCalledWith(kind, saved.id);
    expect(panel()?.draft).toMatchObject(saved);
    expect(panel()?.dirty).toBe(false);
    expect(all(root).some((el) => el.type === 'a-button' && content(el) === '保存')).toBe(false);
    expect(editor.visible).toBe(true);
  });
  it('凭证回读中失去修改权，保留最新分录但不再允许保存', async () => {
    const { editor, root, panel } = mount();
    await editor.showModal('update', voucher.id);
    await settle();
    panel()!.draft.remark = '新摘要';
    await settle();
    const latest = { ...voucher, version: 1, remark: '新摘要' };
    let finish!: () => void;
    api.detail.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve({ data: latest }); }));
    const saving = click(root, '保存');
    await settle();
    expect(api.detail).toHaveBeenCalledTimes(2);
    access.denied.add('finance:voucher:update');
    finish();
    await saving;
    await settle();
    expect(panel()?.draft).toMatchObject(latest);
    expect(panel()?.dirty).toBe(false);
    expect(all(root).some((el) => el.type === 'a-button' && content(el) === '保存')).toBe(false);
    expect(api.save).toHaveBeenCalledTimes(1);
  });
  it('账套跨页查名称、排编号，快速条件取交集，重置不改凭证草稿', async () => {
    const { editor, root, panel, picker, find, header } = mount();
    api.page.mockResolvedValue({ data: { list: [target], total: PAGE_SIZE + 3 } });
    await editor.showModal('update', voucher.id);
    await settle();
    await click(root, '选择');
    expect(header('choose')).toBeUndefined();
    find('a-pagination').onChange(2, PAGE_SIZE);
    await settle();
    expect(api.page).toHaveBeenLastCalledWith('book', expect.objectContaining({ pageNum: 2 }));
    find('input')['onUpdate:value'](' BK ');
    header('name')!.onFilter('乙账套');
    await settle();
    expect(api.page).toHaveBeenLastCalledWith('book', expect.objectContaining({
      pageNum: 1, keyword: 'BK', status: 'ENABLED', headerFilters: [{ field: 'name', value: '乙账套' }],
    }));
    header('number')!.onSort();
    await settle();
    expect(api.page).toHaveBeenLastCalledWith('book', expect.objectContaining({
      headerSort: { field: 'number', asc: true }, headerFilters: [{ field: 'name', value: '乙账套' }],
    }));
    expect(find('a-pagination').total).toBe(PAGE_SIZE + 3);
    const changed = Number(PAGE_SIZE_OPTIONS.find(size => Number(size) !== PAGE_SIZE));
    find('a-pagination').onChange(2, changed);
    await settle();
    expect(api.page).toHaveBeenLastCalledWith('book', expect.objectContaining({ pageNum: 1, pageSize: changed }));
    await click(picker(), '重置');
    expect(api.page).toHaveBeenLastCalledWith('book', expect.objectContaining({
      pageNum: 1, headerSort: undefined, headerFilters: undefined, keyword: '',
    }));
    await click(picker(), '取消');
    expect(panel()!.draft.bookId).toBe('11');
    expect(panel()!.dirty).toBe(false);
  });
  it.each(['book', 'template'])('隐藏编号后仍能按名称查排并双击选用 %s', async (kind) => {
    const { editor, root, panel, find, header } = mount();
    const book = kind === 'book';
    access.denied.add((book ? 'financeBook' : 'financeTemplate') + '.number');
    const row = { ...(book ? target : template), number: undefined };
    api.page.mockResolvedValue({ data: { list: [row], total: 1 } });
    if (book) await editor.showModal('update', voucher.id);
    else await editor.showModal('generate');
    await settle();
    await click(root, '选择');
    expect(header('number')).toBeUndefined();
    expect(header('choose')).toBeUndefined();
    header('name')!.onSort();
    await settle();
    expect(api.page).toHaveBeenLastCalledWith(kind, expect.objectContaining({
      keyword: undefined, status: 'ENABLED', headerSort: { field: 'name', asc: true },
    }));
    const table = find('table');
    const custom = table['custom-row'] ?? table.customRow;
    custom(table.dataSource[0]).onDblclick({ target: null });
    await settle();
    expect(panel()!.draft[book ? 'bookId' : 'templateId']).toEqual(row.id);
  });
  it('原单金额按往来口径查询，翻页与重置保留明确选入的跨页原单，确认后按版本生成', async () => {
    const { root, picker, find, header, panel } = await generate();
    await click(root, '选择原单');
    await click(picker(), '选入');
    api.finance.mockResolvedValue({ data: { list: [another], total: PAGE_SIZE + 1 } });
    find('a-pagination').onChange(2, PAGE_SIZE);
    await settle();
    expect(api.finance).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 2, status: 'POSTED' }));
    find('input')['onUpdate:value']('RE-');
    header('amount')!.onFilter('213.1');
    await settle();
    header('date')!.onSort();
    await settle();
    expect(api.finance).toHaveBeenLastCalledWith(expect.objectContaining({
      keyword: 'RE-', pageNum: 1, status: 'POSTED',
      headerFilters: [{ field: 'baseAmount', value: '213.1' }], headerSort: { field: 'date', asc: true },
    }));
    expect(api.cost).not.toHaveBeenCalled();
    header('amount')!.onSort();
    await settle();
    expect(api.finance).toHaveBeenLastCalledWith(expect.objectContaining({ headerSort: { field: 'baseAmount', asc: true } }));
    await click(picker(), '选入');
    await click(picker(), '重置');
    expect(panel()!.draft.sourceNumbers).toBeUndefined();
    await click(picker(), '确定选入 2 张');
    expect(panel()!.draft.sourceNumbers).toEqual([source.number, another.number]);
    const stored = { ...voucher, version: 4, number: 'VCH-01', templateId: template.id, templateName: template.name };
    api.detail.mockResolvedValueOnce({ data: stored });
    await click(root, '生成草稿');
    expect(api.save).toHaveBeenCalledWith('voucher', 'generate', expect.objectContaining({
      templateId: template.id, templateVersion: template.version,
      sources: [{ id: source.id, version: source.version }, { id: another.id, version: another.version }],
    }));
    expect(api.detail).toHaveBeenCalledWith('voucher', voucher.id);
    expect(panel()!.draft).toMatchObject(stored);
    expect(panel()!.dirty).toBe(false);
    expect(content(root)).not.toContain('生成草稿');
    panel()!.draft.lines[0].memo = '复核借方';
    await settle();
    expect(panel()!.dirty).toBe(true);
    api.detail.mockResolvedValueOnce({ data: { ...stored, version: 5, lines: [{ ...stored.lines[0], memo: '复核借方' }, stored.lines[1]] } });
    await click(root, '保存');
    expect(api.save).toHaveBeenLastCalledWith('voucher', 'update', {
      id: stored.id, version: 4, lines: [{ id: '21', memo: '复核借方' }, { id: '22' }],
    });
    expect(panel()!.draft.version).toBe(5);
    expect(panel()!.draft.lines[0].memo).toBe('复核借方');
    expect(panel()!.dirty).toBe(false);
  });
  it('外来凭证保存后读取失败时留窗提示，不能重复建单', async () => {
    const { editor, root, panel } = mount();
    await editor.showModal('external');
    await settle();
    Object.assign(panel()!.draft, { bookId: voucher.bookId, externalNo: voucher.externalNo, date: voucher.date, lines: voucher.lines });
    api.detail.mockRejectedValueOnce(new Error('offline'));
    await click(root, '保存');
    expect(editor.visible).toBe(true);
    expect(all(root).find((el) => el.type === 'a-alert')?.props.message).toContain('已保存');
    expect(panel()?.dirty).toBe(false);
    expect(all(root).some((el) => el.type === 'a-button' && content(el) === '保存')).toBe(false);
    expect(api.save).toHaveBeenCalledTimes(1);
  });
  it('分摊单按授权额和分摊单号查排，不向往来接口发送条件或回退使用其他金额', async () => {
    const { root, picker, find, header, panel } = await generate('costshare');
    api.cost.mockResolvedValue({ data: { list: [{ ...source, amount: undefined }], total: 1 } });
    await click(root, '选择原单');
    find('input')['onUpdate:value']('CT');
    header('amount')!.onSort();
    await settle();
    header('amount')!.onFilter('7');
    await settle();
    expect(api.cost).toHaveBeenLastCalledWith({
      number: 'CT', pageNum: 1, pageSize: PAGE_SIZE, status: 'POSTED',
      headerFilters: [{ field: 'amount', value: '7' }], headerSort: { field: 'amount', asc: true },
    });
    expect(api.finance).not.toHaveBeenCalled();
    expect(find('table').dataSource[0].amount).toBeUndefined();
    await click(picker(), '选入');
    await click(picker(), '取消');
    expect(panel()!.draft.sourceNumbers).toBeUndefined();
    await click(root, '选择原单');
    expect(api.cost).toHaveBeenLastCalledWith(expect.objectContaining({ headerFilters: undefined, headerSort: undefined, number: '' }));
    expect(content(picker())).toContain('确定选入 0 张');
  });
  it('重选同版模板保留原单，换版提示并清理旧来源，取消选用不损坏草稿', async () => {
    const { root, picker, find, panel } = await generate();
    await click(root, '选择原单');
    await click(picker(), '选入');
    await click(picker(), '确定选入 1 张');
    api.page.mockResolvedValueOnce({ data: { list: [template], total: 1 } });
    await click(root, '选择');
    await click(picker(), '选用');
    expect(panel()!.draft.sourceNumbers).toEqual([source.number]);
    api.page.mockResolvedValue({ data: { list: [{ ...template, version: template.version + 1 }], total: 1 } });
    await click(root, '选择');
    expect(find('a-alert').message).toContain('1 张原单');
    await click(picker(), '取消');
    expect(panel()!.draft.sourceNumbers).toEqual([source.number]);
    await click(root, '选择');
    await click(picker(), '选用');
    expect(panel()!.draft.sourceNumbers).toBeUndefined();
    expect(panel()!.draft.templateVersion).toBe(template.version + 1);
  });
  it('末页数据减少后回到最后一个有效页，旧页结果不可再操作', async () => {
    const { root, find, picker } = await generate();
    await click(root, '选择原单');
    const previous = all(picker()).find(el => el.type === 'a-button' && content(el) === '选入')!.props.onClick;
    api.finance.mockResolvedValueOnce({ data: { list: [], total: 1 } })
      .mockResolvedValueOnce({ data: { list: [another], total: 1 } });
    find('a-pagination').onChange(2, PAGE_SIZE);
    await settle();
    expect(api.finance).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1 }));
    expect(find('table').dataSource[0].number).toBe(another.number);
    previous();
    await settle();
    expect(content(picker())).toContain('确定选入 0 张');
  });
  it('请求取消后重开，旧记录不能覆盖当前项，查询失败清旧页及总数', async () => {
    const { editor, root, picker, find, header } = mount();
    let release!: (result: unknown) => void;
    api.page.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    await editor.showModal('update', voucher.id);
    await settle();
    await click(root, '选择');
    await click(picker(), '取消');
    await click(root, '选择');
    release({ data: { list: [{ ...target, name: '旧内容' }], total: 6 } });
    await settle();
    expect(find('table').dataSource[0].name).toBe(target.name);
    expect(find('a-pagination').total).toBe(1);
    api.page.mockRejectedValueOnce(new Error('读取失败'));
    header('number')!.onSort();
    await settle();
    expect(find('table').dataSource).toEqual([]);
    expect(find('a-pagination').total).toBe(0);
    expect(find('a-alert').message).toContain('读取失败');
    await click(picker(), '重置');
    expect(find('table').dataSource[0].name).toBe(target.name);
  });
  it.each([
    ['receipt', 'financeReceipt.exchangeRate'], ['receipt', 'finance:receipt:query'], ['receipt', 'financeReceipt.baseAmount'],
    ['costshare', 'costShare.adjustment'], ['costshare', 'cost:share:voucher'],
  ])('来源 %s 缺少 %s 时不发出可用于反推权限的查排请求', async (kind, missing) => {
    access.denied.add(missing);
    const { root } = await generate(kind);
    const sourceButton = all(root).find(el => el.props.onClick && content(el) === '选择原单')!;
    expect(sourceButton.props.disabled).toBe(true);
    sourceButton.props.onClick();
    await settle();
    expect(api.finance).not.toHaveBeenCalled();
    expect(api.cost).not.toHaveBeenCalled();
  });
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
    api.detail.mockResolvedValueOnce({ data: { ...draft, version: 2, status: 'APPROVED' } });
    await click(root, '保存');
    expect(api.save).toHaveBeenCalledWith('voucher', 'update', {
      id: voucher.id, version: voucher.version, bookId: target.id, remark: '换账说明', lines: [{ id: '21', memo: '修订借方' }, { id: '22' }],
    });
    expect(panel()?.draft).toMatchObject({ version: 2, status: 'APPROVED' });
    expect(panel()?.dirty).toBe(false);
    expect(all(root).some((el) => el.type === 'a-button' && content(el) === '保存')).toBe(false);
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
    api.detail.mockResolvedValueOnce({ data: { ...voucher, version: 1, bookId: target.id, externalNo: undefined } });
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
