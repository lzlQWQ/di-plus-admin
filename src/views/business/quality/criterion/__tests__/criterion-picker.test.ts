import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { PAGE_SIZE, PAGE_SIZE_OPTIONS, applyPageSettings } from '/@/constants/common-const';
import type { QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';
import Picker from '../components/criterion-picker.vue';

const api = vi.hoisted(() => ({ page: vi.fn(), selection: vi.fn(), captureError: vi.fn(), session: 1 }));
const user = reactive({
  permissionVersion: 1,
  permissionsReady: true,
  denied: new Set<string>(),
  hasPermission: (permission: string) => !user.denied.has(permission),
  canViewField: (_resource: string, field: string) => !user.denied.has(field),
});
vi.mock('/@/api/business/quality/criterion/criterion-api', () => ({ qualityCriterionApi: api }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.captureError } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({ id: api.session }), getSessionGeneration: () => api.session, isCurrentSession: (session: { id: number }) => session.id === api.session }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { loading: vi.fn() } }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup: (_, { attrs, slots }) => () => attrs.open ? h('panel', attrs, [...slots.default?.() ?? [], ...slots.footer?.() ?? []]) : null,
  }),
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));

const first: QualityCriterionVO = { id: '9007199254740993711', version: 0, name: '色牢度', kind: 'ITEM', disabledFlag: false, parentName: '面料' };
const second = { ...first, id: '9007199254740993712', version: 5, name: '缩水率' };
const third = { ...first, id: '9007199254740993713', version: 7, name: '水洗标' };
const candidates = (list: QualityCriterionVO[], total = list.length) => ({ data: { list, total } });
const initial = { defaultSize: PAGE_SIZE, options: PAGE_SIZE_OPTIONS.map(Number) };
let unmount: (() => void) | undefined;
beforeEach(() => {
  vi.resetAllMocks();
  user.denied.clear();
  user.permissionsReady = true;
  api.page.mockResolvedValue(candidates([first, second]));
  api.selection.mockImplementation(async (item) => ({ data: [item] }));
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  applyPageSettings(initial);
});

function mount(props: Record<string, unknown> = {}) {
  const root = node('root');
  const apply = vi.fn();
  const pick = vi.fn();
  const options = reactive({ kind: 'ITEM', remaining: 25, withLevels: true, applyBatch: apply, onPick: pick, ...props });
  const app = renderer.createApp(defineComponent({ setup: () => () => h(Picker, options as InstanceType<typeof Picker>['$props']) }));
  for (const tag of ['button', 'form', 'row', 'form-item', 'input', 'space', 'tag', 'alert', 'pagination']) app.component('a-' + tag, container(tag));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { slots, attrs }) => () => {
      const columns = attrs.columns as object[];
      return h('table', attrs, [
        ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
        ...(attrs.dataSource as QualityCriterionVO[]).flatMap((record) => columns.flatMap((column) => slots.bodyCell?.({ column, record }) ?? [])),
      ]);
    },
  }));
  app.mount(root);
  unmount = () => app.unmount();
  const find = (type: string) => all(root).find((item) => item.type === type)!.props;
  const table = () => find('table');
  const header = (field: string) => all(root).find((item) => item.type === 'header' && item.props.field === field)!.props;
  const selection = () => table()['row-selection'] ?? table().rowSelection;
  const customRow = (index = 0) => (table()['custom-row'] ?? table().customRow)(table().dataSource[index], index);
  const button = (label: string) => all(root).find((item) => item.type === 'button' && content(item).trim() === label)?.props;
  const check = async (...ids: string[]) => { selection().onChange(ids); await settle(); };
  const go = async (page: number, size = PAGE_SIZE) => { find('pagination').onChange(page, size); await settle(); };
  const open = async () => { await click(root, '选择检验项目'); };
  return { root, apply, pick, find, table, header, selection, customRow, button, check, go, open, options };
}

describe('品质参数选择', () => {
  it('默认不选，双击只切换勾选，跨页核对后按勾选顺序一次带入', async () => {
    api.page.mockResolvedValueOnce(candidates([first, second], 13)).mockResolvedValueOnce(candidates([third], 13));
    const { open, root, check, table, selection, customRow, go, apply, pick, button } = mount();
    await open();
    expect(selection().selectedRowKeys).toEqual([]);
    expect(button('带入已选')?.disabled).toBe(true);
    await customRow(1).onDblclick({ target: {} });
    await settle();
    expect(selection().selectedRowKeys).toEqual([second.id]);
    await check(first.id, second.id);
    await go(2);
    expect(selection().selectedRowKeys).toEqual([]);
    await check(third.id);
    await click(root, '核对已选（3）');
    expect(table().dataSource.map((item: QualityCriterionVO) => item.id)).toEqual([second.id, first.id, third.id]);
    expect(api.selection).not.toHaveBeenCalled();
    await check(second.id, third.id);
    await click(root, '带入已选（2）');
    expect(apply).toHaveBeenCalledExactlyOnceWith([{ item: second, levels: [] }, { item: third, levels: [] }]);
    expect(pick).not.toHaveBeenCalled();
    expect(all(root).some((item) => item.type === 'panel')).toBe(false);
  });

  it('已带入、来源缺失、停用、同名项目不可选', async () => {
    const duplicate = { ...third, name: second.name };
    const disabled = { ...first, id: '41', disabledFlag: true };
    const unnamed = { ...first, id: '42', name: undefined };
    api.page.mockResolvedValue(candidates([first, second, duplicate, disabled, unnamed]));
    const { open, selection, check, find, root, apply } = mount({
      uniqueNames: true, existing: (row: QualityCriterionVO) => row.id === first.id ? '已带入' : undefined,
    });
    await open();
    for (const row of [first, disabled, unnamed]) expect(selection().getCheckboxProps(row).disabled).toBe(true);
    await check(second.id, duplicate.id);
    expect(find('alert').message).toContain('同名');
    expect(selection().selectedRowKeys).toEqual([]);
    await check(second.id);
    expect(selection().getCheckboxProps(duplicate).disabled).toBe(true);
    await click(root, '取消');
    expect(apply).not.toHaveBeenCalled();
    await open();
    expect(selection().selectedRowKeys).toEqual([]);
  });

  it('初选超过剩余行数不截断，数量变小仍允许取消勾选', async () => {
    const { open, check, selection, find, options, button } = mount({ remaining: 1 });
    await open();
    await check(first.id, second.id);
    expect(find('alert').message).toContain('超过');
    expect(selection().selectedRowKeys).toEqual([]);
    await check(first.id);
    expect(selection().getCheckboxProps(second).disabled).toBe(true);
    options.remaining = 0;
    await settle();
    expect(button('带入已选（1）')?.disabled).toBe(true);
    expect(selection().getCheckboxProps(first).disabled).toBe(false);
    await check();
    expect(selection().selectedRowKeys).toEqual([]);
  });

  it('翻页沿用已查询名称，表头查询回第一页，重置保留每页数量和已选', async () => {
    const { open, root, find, go, check, selection, header } = mount();
    await open();
    find('input')['onUpdate:value'](' 色 ');
    find('form').onFinish();
    await settle();
    find('input')['onUpdate:value']('未查询');
    await go(2);
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 2, keyword: '色', disabledFlag: false, kind: 'ITEM' }));
    await check(first.id);
    await go(3, 20);
    header('name').onSort();
    await settle();
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, keyword: '色', pageSize: 20, headerSort: { field: 'name', asc: true } }));
    await click(root, '重置');
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, keyword: '', pageSize: 20, headerSort: undefined }));
    expect(selection().selectedRowKeys).toEqual([first.id]);
    applyPageSettings({ defaultSize: 30, options: [30, 35] });
    await settle();
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, pageSize: 30 }));
  });

  it('核对清单按表头过滤期间不能带入被隐藏项，清除后恢复，取消不会写入', async () => {
    const { open, root, check, header, button, apply } = mount();
    await open();
    await check(first.id, second.id);
    await click(root, '查看已选（2）');
    header('name').onFilter('缩水');
    await settle();
    expect(button('带入已选（2）')?.disabled).toBe(true);
    await click(root, '清除筛选与排序');
    expect(button('带入已选（2）')?.disabled).toBe(false);
    await click(root, '取消');
    expect(apply).not.toHaveBeenCalled();
  });

  it('已选清单不清空候选表头，返回翻页继续使用原筛选与排序', async () => {
    const { open, root, check, header, go } = mount();
    await open();
    header('name').onFilter('牢度');
    await settle();
    header('sortOrder').onSort();
    await settle();
    await check(first.id);
    await click(root, '查看已选（1）');
    header('name').onFilter('色');
    await settle();
    await click(root, '返回候选');
    await go(2);
    const request = api.page.mock.lastCall?.[0];
    expect(request.headerSort).toEqual({ field: 'sortOrder', asc: true });
    expect(JSON.stringify(request.headerFilters)).toContain('牢度');
  });

  it.each(['版本变化', '状态变化', '来源错位', '级别错位', '请求失败'])('%s 时保留已选但不插入任何项目', async (condition) => {
    api.selection.mockResolvedValueOnce({ data: [first] });
    if (condition === '请求失败') api.selection.mockRejectedValueOnce(new Error('request failed'));
    else {
      const invalid = {
        版本变化: [{ ...second, version: 6 }],
        状态变化: [{ ...second, disabledFlag: true }],
        来源错位: [first],
        级别错位: [second, { ...first, kind: 'LEVEL', parentId: first.id, accepted: true }],
      };
      api.selection.mockResolvedValueOnce({ data: invalid[condition as keyof typeof invalid] });
    }
    const { open, root, check, find, selection, apply } = mount();
    await open();
    await check(first.id, second.id);
    await click(root, '带入已选（2）');
    expect(apply).not.toHaveBeenCalled();
    expect(find('alert').message).toContain('未带入');
    expect(find('alert').message).toContain(second.name);
    expect(content(root)).toContain('核对失败');
    expect(selection().selectedRowKeys).toEqual([first.id, second.id]);
    await check(first.id);
    expect(content(root)).not.toContain('核对失败');
    expect(api.selection).toHaveBeenCalledTimes(2);
  });

  it('带入期间禁止重复提交，最多四个来源并发核对，取消后不发起后批请求', async () => {
    const rows = Array.from({ length: 7 }, (_, index) => ({ ...first, id: '51' + index }));
    api.page.mockResolvedValueOnce(candidates(rows));
    const releases: (() => void)[] = [];
    api.selection.mockImplementation((item) => new Promise((resolve) => releases.push(() => resolve({ data: [item] }))));
    const { root, open, check, button, apply } = mount();
    await open();
    await check(...rows.map((row) => row.id));
    const commit = button('带入已选（7）')!.onClick;
    const pending = commit();
    void commit();
    await settle();
    expect(api.selection).toHaveBeenCalledTimes(4);
    expect(button('核对中 0 / 7')?.disabled).toBe(true);
    await click(root, '取消');
    releases.forEach((done) => done());
    await pending;
    expect(api.selection).toHaveBeenCalledTimes(4);
    expect(apply).not.toHaveBeenCalled();
  });

  it.each(['切换草稿', '权限收回', '更换会话', '只读'])('%s 后旧响应不得回填', async (condition) => {
    let finish!: () => void;
    api.selection.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve({ data: [first] }); }));
    const { open, check, button, options, apply } = mount({ target: {} });
    await open();
    await check(first.id);
    const pending = button('带入已选（1）')!.onClick();
    if (condition === '切换草稿') Object.assign(options, { target: {} });
    if (condition === '权限收回') user.denied.add('accepted');
    if (condition === '更换会话') api.session++;
    if (condition === '只读') Object.assign(options, { disabled: true });
    await settle();
    finish();
    await pending;
    expect(apply).not.toHaveBeenCalled();
  });

  it('父表校验未通过时不关闭、不清空选择，级别按来源顺序传递', async () => {
    const levels = ['合格', '不合格'].map((name, index) => ({
      name, kind: 'LEVEL', disabledFlag: false, accepted: index === 0, id: '9' + index, parentId: first.id,
    }));
    api.selection.mockResolvedValueOnce({ data: [first, ...levels] });
    const { open, root, check, find, button, apply } = mount();
    apply.mockReturnValue('无级别填写权限');
    await open();
    await check(first.id);
    await click(root, '带入已选（1）');
    expect(apply).toHaveBeenCalledExactlyOnceWith([{ item: first, levels }]);
    expect(find('alert').message).toBe('无级别填写权限');
    expect(button('带入已选（1）')?.disabled).toBe(false);
  });

  it('无查询授权不加载；部分字段授权时不暴露备注和英文名', async () => {
    user.denied.add('quality:criterion:query');
    user.denied.add('nameEn');
    user.denied.add('remark');
    const { open, button, table } = mount();
    expect(button('选择检验项目')).toBeUndefined();
    expect(api.page).not.toHaveBeenCalled();
    user.denied.delete('quality:criterion:query');
    await settle();
    await open();
    expect(table().columns.map((column: { dataIndex: string }) => column.dataIndex)).toEqual(['name', 'parentName', 'sortOrder']);
  });

  it('核对期间每页条数移除，返回候选重新读取新页大小', async () => {
    const { open, root, check, find } = mount();
    await open();
    await check(first.id);
    await click(root, '查看已选（1）');
    const calls = api.page.mock.calls.length;
    applyPageSettings({ defaultSize: 12, options: [12, 36] });
    await settle();
    expect(api.page).toHaveBeenCalledTimes(calls);
    await click(root, '返回候选');
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, pageSize: 12 }));
    expect(find('pagination')['page-size']).toBe(12);
  });
  it('在途查询取消，重新打开后迟到载荷不能覆盖新清单', async () => {
    let resolve!: () => void;
    api.page.mockImplementationOnce(() => new Promise((done) => { resolve = () => done(candidates([first])); }));
    api.page.mockResolvedValueOnce(candidates([third]));
    const { open, root, table } = mount();
    await open();
    await click(root, '取消');
    await open();
    resolve();
    await settle();
    expect(table().dataSource).toEqual([third]);
  });
  it('档案单选保留值域核验兼容', async () => {
    const level = { kind: 'LEVEL', disabledFlag: false, accepted: true, name: '良', id: '14', parentId: first.id };
    api.selection.mockResolvedValueOnce({ data: [first, level] });
    const { open, customRow, pick } = mount({ applyBatch: undefined });
    await open();
    await customRow().onDblclick({ target: {} });
    await settle();
    expect(pick).toHaveBeenCalledExactlyOnceWith(first, [level]);
  });
  it('检验参数父级选择保持单选，行回车沿用旧事件，无额外级别查询', async () => {
    const category = { ...first, kind: 'CATEGORY' as const, name: '面料' };
    api.page.mockResolvedValueOnce(candidates([category]));
    const { root, customRow, selection, pick } = mount({ kind: 'CATEGORY', withLevels: false, applyBatch: undefined });
    await click(root, '选择项目类别');
    expect(selection()).toBeUndefined();
    const target = {};
    customRow().onKeydown({ target, currentTarget: target, key: 'Enter', preventDefault: vi.fn() });
    await settle();
    expect(pick).toHaveBeenCalledExactlyOnceWith(category, []);
    expect(api.selection).not.toHaveBeenCalled();
  });
});
