import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { h, reactive } from 'vue';
import type { FormInstance } from 'ant-design-vue';
import { renderer, node, settle } from '/@/test-utils/renderer';
import { materialColorIssue, materialColorLabel, materialColorOptions } from '/@/api/business/material/item/item-model';
import { changes, writableMaterialRows, useCatalogEditor, useCatalogTable, type CatalogRow, type FieldSpec } from '../catalog';
import { buildTree, filterCategories, selectableCategory } from '/@/components/business/product/category-tree-select/tree';

const api = vi.hoisted(() => ({
  queryDetail: vi.fn(),
  queryPage: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateDisabled: vi.fn(),
  updateApproval: vi.fn(),
  delete: vi.fn(),
  categoryDetail: vi.fn(),
}));
const notices = vi.hoisted(() => ({ error: vi.fn(), confirm: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() }));
const access = reactive({ view: new Set<string>(), edit: new Set<string>(), actions: new Set<string>(), active: true });
vi.mock('/@/api/business/product/color/color-api', () => ({ productColorApi: api, productColorCategoryApi: { queryDetail: api.categoryDetail } }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('ant-design-vue', () => ({ message: notices, theme: { useToken: () => ({ token: { value: {} } }) }, Modal: { confirm: notices.confirm } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: () => access.active,
  isStaleSessionError: () => false,
  readSaveFailure: (e: { code: number }) => e,
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (perm: string) => access.actions.has(perm),
    canViewField: (resource: string, field: string) => resource === 'productColor' && access.view.has(field),
    canEditField: (resource: string, field: string) => resource === 'productColor' && access.view.has(field) && access.edit.has(field),
  }),
}));

const fields: FieldSpec[] = [
  { key: 'code', title: '色号', required: true },
  { key: 'name', title: '色名', required: true },
  { key: 'categoryId', title: '分类', move: true, required: true },
  { key: 'commonFlag', title: '常用色' },
  { key: 'sortOrder', title: '排序号' },
  { key: 'customerColorCode', title: '客户色号' },
];

describe('档案关联与历史文字共用一个授权字段', () => {
  it.each([
    ['voucherSubjectName', 'voucherSubjectId'],
    ['covenantName', 'covenantId'],
  ] as const)('%s 只提交有权修改的关联差异，同名也能绑定或解除', (key, linkedId) => {
    const spec: FieldSpec[] = [{ key, linkedId, title: '关联档案' }];
    const history = { [key]: '历史名称' };
    const id = '9100000000000000001';
    const linked = { ...history, [linkedId]: id };
    expect(changes(spec, linked, history, () => true)).toEqual({ [linkedId]: id });
    expect(changes(spec, history, linked, () => true)).toEqual({ [linkedId]: null, ...history });
    expect(changes(spec, linked, {}, () => true)).toEqual({ [linkedId]: id });
    expect(changes(spec, history, {}, () => true)).toEqual(history);
    expect(changes(spec, linked, linked, () => true)).toEqual({});
    expect(changes(spec, linked, history, () => false)).toEqual({});
    expect(changes(spec, {}, linked, () => true)).toEqual({ [key]: null, [linkedId]: null });
  });
});
const row: CatalogRow = {
  id: '90071992547409999',
  version: 0,
  name: '藏蓝',
  code: 'B01',
  categoryId: '90071992547409998',
  commonFlag: true,
  sortOrder: 1,
  approvedFlag: false,
  disabledFlag: false,
};
const reload = vi.fn();
const cleanup: (() => void)[] = [];
function setup<T>(hook: () => T) {
  let result!: T;
  const app = renderer.createApp({
    setup() {
      result = hook();
      return () => h('div');
    },
  });
  app.mount(node('root'));
  cleanup.push(() => app.unmount());
  return result;
}
function editor() {
  const state = setup(() => useCatalogEditor('productColor', fields, reload));
  state.formRef.value = { validateFields: vi.fn().mockResolvedValue({}) } as unknown as FormInstance;
  return state;
}
function table() {
  return setup(() =>
    useCatalogTable('productColor', [
      { title: '色号', dataIndex: 'code', width: 100 },
      { title: '色名', dataIndex: 'name', width: 100 },
    ])
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  access.active = true;
  access.actions = new Set(['query', 'add', 'update', 'delete', 'move', 'approve', 'disabled'].map((a) => 'product:color:' + a));
  access.view = new Set([...fields.map((f) => f.key), 'disabledFlag', 'approvedFlag']);
  access.edit = new Set(access.view);
  api.queryDetail.mockResolvedValue({ data: { ...row } });
  api.categoryDetail.mockResolvedValue({ data: { id: row.categoryId, version: 0 } });
  notices.confirm.mockImplementation(({ onOk }) => onOk());
  api.queryPage.mockResolvedValue({ data: { list: [row], total: 1 } });
});
afterEach(() => {
  cleanup.splice(0).forEach((fn) => fn());
});

it('面辅料按颜色行保留顺序和身份，复制不带原编号，未授权不能提交', () => {
  const input = { colors: [{ id: '9007199254740993', code: ' 01 ', name: '蓝' }, { code: '01', name: ' 青 ' }] };
  writableMaterialRows(input, true, () => true);
  expect(input.colors).toEqual([{ id: '9007199254740993', code: ' 01 ', name: '蓝' }, { code: '01', name: ' 青 ' }]);
  writableMaterialRows(input, false, () => true);
  expect(input.colors).toEqual([{ code: ' 01 ', name: '蓝' }, { code: '01', name: ' 青 ' }]);
  writableMaterialRows(input, true, () => false);
  expect(input).not.toHaveProperty('colors');
});

it('同号异名可明确选择，仅保存色号时提示核对；名称和色号至少有一项，按原值校验重复', () => {
  const rows = [{ code: '01', name: '蓝' }, { code: '01', name: '青' }, { code: '02', name: '' }, { code: '', name: '花色' }];
  expect(materialColorIssue(rows)).toBeUndefined();
  expect(rows.map(materialColorLabel)).toEqual(['蓝 (01)', '青 (01)', '02', '花色']);
  expect(materialColorIssue([...rows, { code: '01', name: '蓝' }])).toContain('重复');
  expect(materialColorIssue([...rows, { code: '01 ', name: ' 蓝' }])).toBeUndefined();
  expect(materialColorIssue([{ code: '', name: ' ' }])).toContain('填写');
  expect(materialColorOptions(rows)).toEqual([
    { value: '01', label: expect.stringContaining('核对'), disabled: true },
    { value: '02', label: '02', disabled: false },
  ]);
  expect(materialColorOptions([{ code: '01', name: '红' }])[0]).toMatchObject({ label: '红 (01)', disabled: false });
});

describe('产品基础档案', () => {
  it('编辑分类时不能选自身、后代、失效的历史环或停用分支，允许合法父子和同级引用', () => {
    const rows = [
      { ...row, id: 'A', parentId: null },
      { ...row, id: 'B', parentId: 'A' },
      { ...row, id: 'C', parentId: 'B' },
      { ...row, id: 'D', parentId: 'C' },
      { ...row, id: 'E', parentId: 'A' },
      { ...row, id: 'F', parentId: 'G' },
      { ...row, id: 'G', parentId: 'F' },
      { ...row, id: 'H', parentId: 'G' },
      { ...row, id: 'I', parentId: 'I' },
      { ...row, id: 'J', parentId: null, disabled: true },
      { ...row, id: 'K', parentId: 'J' },
      { ...row, id: 'L', parentId: 'K' },
    ];
    for (const candidates of [rows, rows.filter((r) => r.id !== 'B')]) {
      const tree = buildTree(candidates, (r) => r.id, true, 'B');
      expect(rows.filter((r) => selectableCategory(tree, r.id)).map((r) => r.id)).toEqual(['A', 'E']);
      expect(filterCategories(tree, 'L')).toMatchObject([{ id: 'J', children: [{ id: 'K', disabled: true, children: [{ id: 'L', disabled: true }] }] }]);
    }
    expect(selectableCategory(buildTree(rows, (r) => r.id, true), 'D')).toBe(true);
  });
  it('分类树在父节点不可见时保留可见子分类，禁止移入自身和后代', () => {
    const rows = [
      { ...row, id: 'child', parentId: 'parent' },
      { ...row, id: 'leaf', parentId: 'child' },
      { ...row, id: 'sibling', parentId: 'parent' },
    ];
    const label = (r: CatalogRow) => r.id;
    const tree = buildTree(rows, label, true);
    expect(filterCategories(tree, ' LEAF ')).toMatchObject([{ id: 'child', children: [{ id: 'leaf' }] }]);
    expect(filterCategories(tree, 'parent')).toEqual([]);
    expect(filterCategories(tree, '')).toBe(tree);
    expect(tree).toMatchObject([{ id: 'child', children: [{ id: 'leaf' }] }, { id: 'sibling' }]);
    expect(buildTree(rows, label, true, 'child').map((r) => r.id)).toEqual(['sibling']);
    expect(buildTree(rows, label, false).map((r) => r.id)).toEqual(['child', 'leaf', 'sibling']);
  });
  it('差异保留 null、零、false 和高精度值，不提交不可编辑字段或未改的名称', () => {
    expect(
      changes(
        [...fields, { key: 'workMinutes', title: '工时' }],
        { ...row, name: ' 藏蓝 ', code: '非法', sortOrder: 0, commonFlag: false, customerColorCode: ' ', workMinutes: '99999999999999.9999' },
        { ...row, customerColorCode: 'old' },
        (f) => f.key !== 'code'
      )
    ).toEqual({ sortOrder: 0, commonFlag: false, customerColorCode: null, workMinutes: '99999999999999.9999' });
  });
  it('新增先一次列出全部缺少的修改权限，不开启表单', async () => {
    const form = editor();
    access.edit.delete('code');
    access.edit.delete('name');
    await form.showModal();
    expect(form.open.value).toBe(false);
    expect(notices.warning).toHaveBeenCalledWith(expect.stringContaining('色号、色名'));
  });
  it('只提交新建的可编辑值，原样传长 ID 并防止重复点击', async () => {
    const form = editor();
    access.edit.delete('sortOrder');
    await form.showModal(undefined, { categoryId: row.categoryId, sortOrder: 66 });
    Object.assign(form.draft.value, { name: ' 墨蓝 ', code: 'B02', commonFlag: false, approvedFlag: true, disabledFlag: true });
    await Promise.all([form.save(), form.save()]);
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.create).toHaveBeenCalledWith({ code: 'B02', name: '墨蓝', commonFlag: false, categoryId: row.categoryId });
    expect(reload).toHaveBeenCalledOnce();
  });
  it('编辑无变化不写入，禁止无移类权的夹带修改，保留 version=0', async () => {
    const form = editor();
    access.actions.delete('product:color:move');
    await form.showModal(row);
    form.draft.value.categoryId = '2';
    await form.save();
    expect(api.update).not.toHaveBeenCalled();
    form.draft.value.name = '  深蓝 ';
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: row.id, version: 0, name: '深蓝' });
  });
  it('双击自动编码记录时，只有编码修改权也能直接编辑并按原版本保存', async () => {
    access.edit = new Set(['code']);
    api.queryDetail.mockResolvedValueOnce({ data: { ...row, autoCode: true } });
    const page = table();
    const form = editor();
    page.form.value = reactive(form);
    await page.refresh();
    page.list.customRow(row).onDblclick({ target: null } as MouseEvent);
    await settle();
    expect(form.panelTitle.value).toContain('编辑颜色');
    expect(form.writable('code')).toBe(true);
    expect(form.writable('name')).toBe(false);
    Object.assign(form.draft.value, { code: ' 0007-a ', name: '只读', autoCode: false });
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: row.id, version: 0, code: '0007-a' });
  });
  it.each(['字段只读', '无更新权', '审核锁定', '只读预览'])('自动编码不能绕过%s', async (constraint) => {
    access.edit = new Set(constraint === '字段只读' ? [] : ['code']);
    if (constraint === '无更新权') access.actions.delete('product:color:update');
    api.queryDetail.mockResolvedValueOnce({ data: { ...row, autoCode: true, approvedFlag: constraint === '审核锁定' } });
    const form = editor();
    await form.showModal(row, {}, constraint === '只读预览');
    expect(form.panelTitle.value).toContain('颜色详情');
    expect(form.writable('code')).toBe(false);
    form.draft.value.code = '不能改写';
    await form.save();
    expect(api.update).not.toHaveBeenCalled();
  });
  it('上级记录越界后保留原关联', async () => {
    api.queryDetail.mockResolvedValueOnce({ data: { ...row, categoryId: null } });
    const form = editor();
    await form.showModal(row);
    expect(form.writable('categoryId')).toBe(false);
    form.draft.value.categoryId = '2';
    form.draft.value.sortOrder = 0;
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: row.id, version: 0, sortOrder: 0 });
  });
  it('审核后不开放编辑，过期会话的详情不回填', async () => {
    const form = editor();
    api.queryDetail.mockResolvedValueOnce({ data: { ...row, approvedFlag: true } });
    await form.showModal(row);
    expect(form.open.value).toBe(true);
    expect(form.readOnly.value).toBe(true);
    expect(form.details.value.map((f) => f.text)).toContain('已审核');
    await form.save();
    expect(api.update).not.toHaveBeenCalled();
    form.close();
    const loading = form.showModal(row);
    access.active = false;
    await loading;
    expect(form.draft.value).toEqual({});
    await form.save();
    expect(api.update).not.toHaveBeenCalled();
  });
  it.each([30002, 30004, 30005, 30038])('异常 %s 保留草稿，停用旧表单并提示核对，不重放请求', async (code) => {
    const form = editor();
    await form.showModal(row);
    form.draft.value.name = '新色';
    api.update.mockRejectedValueOnce({ code });
    await form.save();
    expect(form.open.value).toBe(true);
    expect(form.saving.value).toBe(false);
    expect(form.blocked.value).toContain('核对');
    expect(form.writable('name')).toBe(false);
    expect(form.draft.value.name).toBe('新色');
    await form.save();
    expect(api.update).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
  });
  it('列设置不能恢复受限数据，复位筛选保留每页条数和所属尺码组', async () => {
    access.view.delete('name');
    const page = table();
    page.changeColumns([
      { title: '色名', dataIndex: 'name', width: 50 },
      { title: '色号', dataIndex: 'code', width: 80 },
    ]);
    expect(page.columns.value.map((c) => c.dataIndex)).toEqual(['code']);
    Object.assign(page.query, { pageNum: 2, pageSize: 20, keyword: '蓝', groupId: '1', approvedFlag: true });
    page.reset();
    await settle();
    expect(api.queryPage).toHaveBeenCalledWith(
      expect.objectContaining({ pageNum: 1, pageSize: 20, groupId: '1', keyword: undefined, approvedFlag: undefined })
    );
  });
  it('审核和启停分别检查操作权限、状态修改权、行版本', async () => {
    const page = table();
    await page.refresh();
    access.edit.delete('approvedFlag');
    access.actions.delete('product:color:disabled');
    await page.perform(row, 'approve');
    await page.perform(row, 'disabled');
    expect(api.updateApproval).not.toHaveBeenCalled();
    expect(api.updateDisabled).not.toHaveBeenCalled();
    access.edit.add('approvedFlag');
    access.actions.add('product:color:disabled');
    await page.perform({ ...row, version: 3 }, 'approve');
    expect(api.updateApproval).not.toHaveBeenCalled();
    await page.perform(row, 'approve');
    await page.perform(row, 'disabled');
    expect(api.updateApproval).toHaveBeenCalledWith({ id: row.id, version: 0, approvedFlag: true });
    expect(api.updateDisabled).toHaveBeenCalledWith({ id: row.id, version: 0, disabledFlag: true });
  });
  it('快速切换筛选时迟到结果不覆盖最新数据', async () => {
    const page = table();
    let finish!: (data: unknown) => void;
    api.queryPage.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const initial = page.refresh();
    await page.refresh();
    finish({ data: { list: [], total: 0 } });
    await initial;
    expect(page.rows.value).toEqual([row]);
  });
  it('仅查询权可看已审核详情，缺少查看权时不请求关系、不展示状态、不进入保存', async () => {
    access.actions = new Set(['product:color:query']);
    access.view.delete('categoryId');
    access.view.delete('disabledFlag');
    access.edit.clear();
    api.queryDetail.mockResolvedValueOnce({ data: { ...row, approvedFlag: true } });
    const form = editor();
    await form.showModal(row);
    expect(form.open.value).toBe(true);
    expect(form.details.value.map((f) => f.text)).toEqual(expect.arrayContaining(['藏蓝', '已审核']));
    expect(form.details.value.map((f) => f.key)).not.toContain('disabledFlag');
    expect(api.categoryDetail).not.toHaveBeenCalled();
    expect(form.writable('name')).toBe(false);
    await form.save();
    expect(api.update).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
  });
  it('读详情时旧行与旧关联响应不能串行，禁止按同名匹配错行', async () => {
    const form = editor();
    let resolve!: (value: unknown) => void;
    api.categoryDetail.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      })
    );
    const first = form.showModal(row, {}, true);
    await settle();
    const other = { ...row, id: 'P2', name: '新颜色', categoryId: null };
    api.queryDetail.mockResolvedValueOnce({ data: other });
    await form.showModal(other, {}, true);
    resolve({ data: { id: row.categoryId, name: '旧分类' } });
    await first;
    expect(form.original.value.id).toBe(other.id);
    expect(form.details.value.find((f) => f.key === 'categoryId')?.text).toBe('—');
    api.queryDetail.mockResolvedValueOnce({ data: { ...row, name: other.name, id: 'P3' } });
    await form.showModal(row, {}, true);
    expect(form.open.value).toBe(false);
    expect(form.original.value).toEqual({});
    expect(reload).toHaveBeenCalledOnce();
  });
  it('有未保存改动，取消切页或切换目标时保留表单和当前行', async () => {
    const page = table();
    const form = editor();
    page.form.value = reactive(form);
    const other = { ...row, id: 'P2' };
    api.queryPage.mockResolvedValueOnce({ data: { list: [row, other], total: 100 } });
    await page.refresh();
    page.list.locate(row.id);
    await page.list.open();
    expect(form.readOnly.value).toBe(false);
    expect(form.details.value.map(({ key }) => key)).toEqual(['disabledFlag', 'approvedFlag']);
    expect(form.dirty.value).toBe(false);
    form.draft.value.name = '未保存';
    expect(form.dirty.value).toBe(true);
    const requestClose = vi.fn().mockResolvedValue(false);
    form.panel.value = { requestClose };
    await page.pageChange(2, 10);
    await page.list.open(other);
    await page.create();
    expect(requestClose).toHaveBeenCalledTimes(3);
    expect(page.query.pageNum).toBe(1);
    expect(page.list.current?.id).toBe(row.id);
    expect(form.draft.value.name).toBe('未保存');
    expect(api.queryPage).toHaveBeenCalledOnce();
    expect(api.queryDetail).toHaveBeenCalledOnce();
  });
  it('详情自动按权限开放编辑，失去更新权时仍可查看，失去查询权时关闭', async () => {
    const form = editor();
    await form.showModal(row);
    expect(form.writable('name')).toBe(true);
    expect(form.changeLabels.name).toBe('色名');
    form.draft.value.name = '已修改';
    form.draft.value.code = 'B05';
    access.edit.delete('code');
    expect(form.draft.value.code).toBe(row.code);
    expect(form.draft.value.name).toBe('已修改');
    access.view.delete('code');
    expect(form.trackedDraft.value).toEqual({ name: '已修改' });
    access.view.add('code');
    access.edit.add('code');
    expect(form.trackedDraft.value).toEqual({ name: '已修改' });
    const attempt = form.save();
    access.actions.delete('product:color:update');
    await attempt;
    expect(api.update).not.toHaveBeenCalled();
    expect(form.open.value).toBe(true);
    expect(form.readOnly.value).toBe(true);
    expect(form.dirty.value).toBe(false);
    expect(form.details.value.map(({ text }) => text)).toContain('藏蓝');
    access.actions.delete('product:color:query');
    expect(form.open.value).toBe(false);
    expect(form.draft.value).toEqual({});
  });
  it('只有查询权时读取未审核档案，查看状态及关联但不允许保存', async () => {
    access.actions.delete('product:color:update');
    const form = editor();
    await form.showModal(row);
    expect(form.open.value).toBe(true);
    expect(form.readOnly.value).toBe(true);
    expect(form.details.value.map(({ text }) => text)).toEqual(expect.arrayContaining(['藏蓝', row.categoryId, '未审核']));
    await form.save();
    expect(api.update).not.toHaveBeenCalled();
  });
  it('切换时通过面板保存，成功才允许新建，失败保留当前记录与输入', async () => {
    const page = table();
    const form = editor();
    page.form.value = reactive(form);
    await page.refresh();
    page.list.locate(row.id);
    await page.list.open();
    form.draft.value.name = '浅蓝';
    form.panel.value = {
      async requestClose() {
        await form.save();
        return !form.open.value;
      },
    };
    api.update.mockRejectedValueOnce({ code: 30001 });
    await page.create();
    expect(page.list.current?.id).toBe(row.id);
    expect(form.draft.value.name).toBe('浅蓝');
    expect(form.dirty.value).toBe(true);
    await page.create();
    expect(api.update).toHaveBeenCalledTimes(2);
    expect(api.update).toHaveBeenCalledWith({ id: row.id, version: 0, name: '浅蓝' });
    expect(reload).toHaveBeenCalledOnce();
    expect(page.list.current).toBeUndefined();
    expect(form.original.value).toEqual({});
    expect(form.open.value).toBe(true);
    expect(form.dirty.value).toBe(false);
  });
  it('表头筛选和排序随分页请求发送，翻页不提交关键词草稿，重置清空表头条件', async () => {
    const page = table();
    const headerFilters = [{ field: 'code', value: 'C' }],
      headerSort = { field: 'code', asc: false };
    Object.assign(page.query, { pageNum: 3, keyword: '已查询', headerFilters, headerSort });
    await page.search();
    expect(api.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, headerFilters, headerSort }));
    page.query.keyword = '草稿';
    api.queryPage.mockResolvedValueOnce({ data: { list: [row], total: 100 } });
    await page.pageChange(2, 20);
    expect(api.queryPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageNum: 2, pageSize: 20, headerFilters, headerSort, keyword: '已查询' })
    );
    await page.reset();
    expect(api.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, pageSize: 20, headerFilters: [], headerSort: undefined }));
  });
  it('批量设置状态跳过同状态记录、失败中止，勾选与定位互不干扰且禁止双击重放', async () => {
    const page = table();
    const records = [row, { ...row, id: '2', disabledFlag: true }, { ...row, id: '3' }, { ...row, id: '4' }];
    api.queryPage.mockResolvedValueOnce({ data: { list: records, total: 4 } });
    await page.refresh();
    page.list.locate(row.id);
    page.list.table.rowSelection.onChange(records.map((r) => r.id));
    expect(page.list.single).toBeUndefined();
    expect(page.list.current?.id).toBe(row.id);
    api.updateDisabled.mockResolvedValueOnce({}).mockRejectedValueOnce({ code: 30038 });
    await Promise.all([page.batch('disabled', true), page.batch('disabled', true)]);
    expect(api.updateDisabled).toHaveBeenCalledTimes(2);
    expect(api.updateDisabled).toHaveBeenLastCalledWith({ id: '3', version: 0, disabledFlag: true });
    expect(notices.error).toHaveBeenCalledOnce();
    expect(page.list.selected.length).toBe(0);
    expect(page.busy.value).toBe(false);
  });
  it('批量删除取消不发请求，颜色已审核不能删除，审批缺权不开放批量操作', async () => {
    const page = table();
    const approved = { ...row, id: '2', approvedFlag: true };
    api.queryPage.mockResolvedValueOnce({ data: { list: [row, approved], total: 2 } });
    await page.refresh();
    page.list.table.rowSelection.onChange([row.id, approved.id]);
    expect(page.batchRows('delete')).toHaveLength(0);
    access.edit.delete('approvedFlag');
    expect(page.batchRows('approve', true)).toHaveLength(0);
    page.list.table.rowSelection.onChange([row.id]);
    notices.confirm.mockImplementationOnce(({ onCancel }) => onCancel());
    await page.batch('delete');
    expect(api.delete).not.toHaveBeenCalled();
    expect(page.list.selected).toHaveLength(1);
  });
});

it('面辅料扩展字段独立裁剪，复制新增移除规格行 ID，编辑保留显式清空', () => {
  const input = {
    specs: [{ id: '9007199254740993', name: '常规', specWidth: null, specPrice: '33', defaultSpec: false }],
    units: [{ unitId: '9', purchaseQty: '10', unitQty: '1', clothWeight: '0', paperPot: '5' }],
  };
  const permitted = (key: string) => ['specWidth', 'defaultSpec', 'clothWeight'].includes(key);
  writableMaterialRows(input, true, permitted);
  expect(input.specs).toEqual([{ id: '9007199254740993', name: '常规', specWidth: null, defaultSpec: false }]);
  expect(input.units).toEqual([{ unitId: '9', purchaseQty: '10', unitQty: '1', clothWeight: '0' }]);
  writableMaterialRows(input, false, permitted);
  expect(input.specs[0]).not.toHaveProperty('id');
});

describe('基础档案', () => {
  it('按地区短码定位时保留父级路径并排除无关分支', () => {
    const rows = [
      {id:'1',version:0,name:'中国'}, {id:'2',version:0,name:'浙江',parentId:'1'},
      {id:'3',version:0,name:'杭州',parentId:'2'}, {id:'4',version:0,name:'其他',parentId:'1'}
    ];
    const nodes=buildTree(rows, row=>row.name || '', true);
    const result=filterCategories(nodes,'hz',row=>row.id==='3'?'HZ':'');
    expect(result[0].children?.map(n=>n.id)).toEqual(['2']);
    expect(result[0].children?.[0].children?.[0].id).toBe('3');
    expect(buildTree(rows,row=>row.name || '',true,'2')[0].children?.map(n=>n.id)).toEqual(['4']);
  });
  it('仅提交有权编辑的汇率，保留十位精度与显式清空的日期', () => {
    const fields:FieldSpec[]=[{key:'exchangeRate',title:'汇率'}, {key:'endDate',title:'截止日期'}, {key:'baseFlag',title:'本位币'}];
    expect(changes(fields,{exchangeRate:'0.0000000001',endDate:null,baseFlag:true},{exchangeRate:'1',endDate:'2026-01-01'},f=>f.key!=='baseFlag'))
      .toEqual({exchangeRate:'0.0000000001',endDate:null});
  });
  it('更换印章只传文件键，不提交预览数据或只读币种名称', () => {
    const fields:FieldSpec[]=[{key:'sealFileId',title:'印章'}, {key:'currencyId',title:'本位币'}];
    expect(changes(fields,{sealFileId:'2',seal:{id:'2'},currencyName:'测试币'},{sealFileId:'1'},()=>true))
      .toEqual({sealFileId:'2'});
  });
});
