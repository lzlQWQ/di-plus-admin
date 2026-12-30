import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, reactive } from 'vue';
import type { FormInstance } from 'ant-design-vue';
import { renderer, node } from '/@/test-utils/renderer';
import { useCatalogEditor, useCatalogTable } from '/@/components/business/product/catalog';
import { ruleFields } from '/@/constants/business/basic/warehouse-rule/warehouse-rule-const';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  permissionsReady: false,
  queryDetail: vi.fn(),
  queryPage: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateDisabled: vi.fn(),
  delete: vi.fn(),
}));
const warning = vi.hoisted(() => vi.fn());
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/basic/warehouse-rule/warehouse-rule-api', () => ({ warehouseRuleApi: api }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.getRequest }));
vi.mock('ant-design-vue', () => ({
  message: { warning, info: vi.fn(), success: vi.fn() },
  theme: { useToken: () => ({ token: { value: {} } }) },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: () => true,
  isStaleSessionError: () => false,
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: api.permissionsReady,
    hasPermission: (permission: string) => !denied.has(permission),
    canViewField: (resource: string, field: string) => !denied.has('view.' + resource + '.' + field),
    canEditField: (resource: string, field: string) => !denied.has('edit.' + resource + '.' + field),
  }),
}));

const row = {
  id: '90071992547409990',
  version: 0,
  name: '收货',
  business: 'receipt',
  warehouseId: '90071992547409991',
  warehouseName: '面料仓',
  categoryName: '不限',
  departmentName: '采购部',
  priority: 10,
  departmentId: '2',
  disabledFlag: false,
};
const cleanup: (() => void)[] = [];
function mount<T>(hook: () => T) {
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
  const form = mount(() => useCatalogEditor('basicWarehouseRule', ruleFields, vi.fn()));
  form.formRef.value = { validateFields: vi.fn().mockResolvedValue({}) } as unknown as FormInstance;
  return form;
}

beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
  api.permissionsReady = false;
  api.queryDetail.mockResolvedValue({ data: { ...row } });
  api.queryPage.mockResolvedValue({ data: { list: [row], total: 1 } });
});
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()));

describe('默认仓库规则权限与请求', () => {
  it('复制规则保存后原位回读新编号、仓库和版本，下一次编辑只更新复制出的规则', async () => {
    api.permissionsReady = true;
    api.getRequest.mockResolvedValue({ data: { revision: 1, fields: [], appearance: {} } });
    const saved = { ...row, id: '90071992547409996', name: '复制收货', version: 6 };
    api.create.mockResolvedValueOnce({ data: saved.id });
    api.queryDetail.mockImplementation(async (id: string) => ({ data: id === saved.id ? saved : row }));
    const form = editor();
    await form.showModal(undefined, row, false, false, true);
    form.draft.value.name = saved.name;
    expect(await form.save()).toBe(saved.id);
    expect(form.open.value).toBe(true);
    expect(form.draft.value).toMatchObject({ id: saved.id, warehouseId: row.warehouseId, version: 6 });
    expect(form.dirty.value).toBe(false);
    form.draft.value.priority = 5;
    api.queryDetail.mockResolvedValueOnce({ data: { ...saved, priority: 5, version: 9 } });
    expect(await form.save()).toBe(saved.id);
    expect(form.original.value.version).toBe(9);
    expect(form.dirty.value).toBe(false);
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.update.mock.calls[0][0]).toEqual({ id: saved.id, version: 6, priority: 5 });
  });
  it.each(['basic:warehouse:query', 'view.basicWarehouse.code', 'view.basicWarehouse.name', 'edit.basicWarehouseRuleCreate.warehouseId'])(
    '缺少 %s 时阻止新建，不读取关联候选',
    async (permission) => {
      denied.add(permission);
      const form = editor();
      await form.showModal();
      expect(form.open.value).toBe(false);
      expect(warning).toHaveBeenCalledWith(expect.stringContaining('仓库'));
    }
  );
  it('创建与修改分开，修改只发差异，保留零和显式清空', async () => {
    denied.add('edit.basicWarehouseRuleCreate.priority');
    denied.add('edit.basicWarehouseRule.warehouseId');
    const form = editor();
    await form.showModal();
    Object.assign(form.draft.value, row);
    await form.save();
    expect(api.create.mock.calls[0][0]).toEqual({ name: '收货', business: 'receipt', warehouseId: row.warehouseId, departmentId: '2' });
    await form.showModal(row);
    Object.assign(form.draft.value, { priority: 0, departmentId: undefined, warehouseId: '999' });
    await Promise.all([form.save(), form.save()]);
    expect(api.update).toHaveBeenCalledOnce();
    expect(api.update.mock.calls[0][0]).toEqual({ id: row.id, version: 0, priority: 0, departmentId: null });
  });
  it('无权查看的原仓不可被当成空值重置，明确标为不限的分类仍可更换', async () => {
    api.queryDetail.mockResolvedValueOnce({ data: { ...row, warehouseId: null, warehouseName: null } });
    const form = editor();
    await form.showModal(row);
    expect(form.writable('warehouseId')).toBe(false);
    expect(form.writable('categoryId')).toBe(true);
    Object.assign(form.draft.value, { categoryId: '5', warehouseId: '7' });
    await form.save();
    expect(api.update.mock.calls[0][0]).toEqual({ id: row.id, version: 0, categoryId: '5' });
  });
  it.each([
    'system:department:query',
    'material:category:query',
    'view.basicWarehouseRule.categoryId',
    'edit.basicWarehouseRuleCreate.departmentId',
    'edit.basicWarehouseRuleCreate.categoryId',
    'edit.basicWarehouseRuleCreate.priority',
  ])('缺少 %s 不允许定向复制降级为不限', async (permission) => {
    denied.add(permission);
    const form = editor();
    await form.showModal(undefined, row, false, false, true);
    expect(form.open.value).toBe(false);
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('无法完整复制'));
  });
  it('复制时原关联不可见则拦截，原条件完整才允许带入，撤权后立即阻止保存', async () => {
    const form = editor();
    await form.showModal(undefined, { ...row, departmentId: null, departmentName: null }, false, false, true);
    expect(form.open.value).toBe(false);
    await form.showModal(undefined, row, false, false, true);
    expect(form.open.value).toBe(true);
    expect(form.draft.value).toMatchObject({ priority: 10, departmentId: '2', warehouseId: row.warehouseId });
    expect(form.draft.value.name).toBeUndefined();
    form.draft.value.name = '新收货';
    denied.add('edit.basicWarehouseRuleCreate.departmentId');
    await form.save();
    expect(form.open.value).toBe(false);
    expect(api.create).not.toHaveBeenCalled();
  });
  it.each([0, 1])('动态值复核原记录版本 %i，只复制可见且可新增的值，不提交来源主键', async (version) => {
    api.permissionsReady = true;
    const fields = ['ext_new', 'ext_read', 'ext_hidden'].map((code) => ({
      field: { code, name: code, active: true, kind: 'TEXT', anchor: 'record' },
      create: code !== 'ext_read',
      edit: true,
    }));
    const extensions = { ext_new: ['说明'], ext_read: ['只读'], ext_hidden: ['隐藏'] };
    api.getRequest.mockImplementation(async (path: string) => ({
      data: path.endsWith('/extensions')
        ? { revision: 1, fields, appearance: { formHidden: ['ext_hidden'] } }
        : { rows: [{ id: row.id, version, editable: true, extensions }] },
    }));
    const form = editor();
    await form.showModal(undefined, row, false, false, true);
    form.draft.value.name = '新收货';
    await form.save();
    expect(api.getRequest).toHaveBeenCalledWith('/admin/pageFields/basicWarehouseRule/page', { ids: row.id, size: 1 });
    if (version !== row.version) {
      expect(api.create).not.toHaveBeenCalled();
      expect(warning).toHaveBeenCalledWith(expect.stringContaining('扩展资料已变化'));
      return;
    }
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.create.mock.calls[0][0]).toEqual({
      name: '新收货',
      business: 'receipt',
      priority: 10,
      warehouseId: row.warehouseId,
      departmentId: '2',
      extensions: { ext_new: ['说明'] },
    });
    expect(JSON.parse(api.create.mock.calls[0][1].params.pageActions).copy).toBe(true);
  });
  it('撤销仓库查询权后移除名称列和待提交改动', async () => {
    const table = mount(() => useCatalogTable('basicWarehouseRule', [{ title: '仓库', dataIndex: 'warehouseName', width: 150 }]));
    const form = editor();
    await form.showModal(row);
    form.draft.value.warehouseId = '8';
    denied.add('basic:warehouse:query');
    await form.save();
    expect(table.columns.value.some((column) => column.dataIndex === 'warehouseName')).toBe(false);
    expect(api.update).not.toHaveBeenCalled();
  });
  it('启用权限不等于停用，重置清空条件但保留每页条数', async () => {
    const table = mount(() => useCatalogTable('basicWarehouseRule', []));
    await table.refresh();
    table.list.locate(row.id);
    denied.add('basic:warehouseRule:disable');
    expect(table.batchRows('disabled', true)).toEqual([]);
    denied.delete('basic:warehouseRule:disable');
    expect(table.batchRows('disabled', true)).toHaveLength(1);
    Object.assign(table.query, { business: 'receipt', departmentId: '3', categoryId: '4', warehouseId: row.warehouseId, pageSize: 50 });
    await table.reset();
    expect(table.appliedQuery()).toMatchObject({
      business: undefined,
      departmentId: undefined,
      categoryId: undefined,
      warehouseId: undefined,
      pageSize: 50,
    });
  });
});
