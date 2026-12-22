import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { h, reactive } from 'vue';
import type { FormInstance } from 'ant-design-vue';
import { renderer, node, settle } from '/@/test-utils/renderer';
import { changes, useCatalogEditor, useCatalogTable, type CatalogRow, type FieldSpec } from '../catalog';
import { buildTree } from '../category-tree-select/tree';

const api = vi.hoisted(() => ({
  queryDetail: vi.fn(),
  queryPage: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateDisabled: vi.fn(),
  updateApproval: vi.fn(),
}));
const notices = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), info: vi.fn() }));
const access = reactive({ view: new Set<string>(), edit: new Set<string>(), actions: new Set<string>(), active: true });
vi.mock('/@/api/business/product/color/color-api', () => ({ productColorApi: api, productColorCategoryApi: {} }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('ant-design-vue', () => ({ message: notices, Modal: {} }));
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
      { title: '操作', dataIndex: 'operate', width: 170 },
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
  api.queryPage.mockResolvedValue({ data: { list: [row], total: 1 } });
});
afterEach(() => {
  cleanup.splice(0).forEach((fn) => fn());
});

describe('产品基础档案', () => {
  it('分类树在父节点不可见时保留可见子分类，禁止移入自身和后代', () => {
    const rows = [
      { ...row, id: 'child', parentId: 'parent' },
      { ...row, id: 'leaf', parentId: 'child' },
      { ...row, id: 'sibling', parentId: 'parent' },
    ];
    const label = (r: CatalogRow) => r.id;
    expect(buildTree(rows, label, true)).toMatchObject([{ id: 'child', children: [{ id: 'leaf' }] }, { id: 'sibling' }]);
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
    expect(form.open.value).toBe(false);
    const loading = form.showModal(row);
    access.active = false;
    await loading;
    expect(form.draft.value).toEqual({});
    await form.save();
    expect(api.update).not.toHaveBeenCalled();
  });
  it.each([30002, 30004, 30005, 30038])('异常 %s 关闭旧表单并重新核对，无自动重放', async (code) => {
    const form = editor();
    await form.showModal(row);
    form.draft.value.name = '新色';
    api.update.mockRejectedValueOnce({ code });
    await form.save();
    expect(form.open.value).toBe(false);
    expect(form.saving.value).toBe(false);
    expect(api.update).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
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
});
