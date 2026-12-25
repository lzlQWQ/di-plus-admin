/**
 * 面辅料货位的查询与表单权限。
 * @author lzl
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { h, reactive } from 'vue';
import type { FormInstance } from 'ant-design-vue';
import { renderer, node } from '/@/test-utils/renderer';
import { useCatalogEditor, useCatalogTable } from '/@/components/business/product/catalog';
import { provideDesign } from '/@/components/business/design/page-design';
import { columns, fields } from '/@/constants/business/material/item/item-const';

const api = vi.hoisted(() => ({ queryDetail: vi.fn(), queryPage: vi.fn(), update: vi.fn(), create: vi.fn() }));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/material/item/item-api', () => ({ materialItemApi: api, materialAccessoryApi: api }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), info: vi.fn() }, theme: { useToken: () => ({ token: { value: {} } }) }, Modal: {} }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, isStaleSessionError: () => false }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (perm: string) => !denied.has(perm),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  }),
}));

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

const line = { id: '8', locationId: '9', locationName: '东区', specName: '20 cm', colorCode: '001', enabled: false };
const row = { id: '10', version: 2, locations: [line] };
beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
  api.queryDetail.mockResolvedValue({ data: row });
  api.queryPage.mockResolvedValue({ data: { list: [], total: 0 } });
});
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

describe.each(['materialItem', 'materialAccessory'] as const)('%s 货位', (resource) => {
  function editor() {
    const design = setup(() => provideDesign(resource));
    design.fields.value = [
      {
        field: { code: 'ext_number', name: '打样克重', kind: 'NUMBER', anchor: 'name', searchable: true, inList: true, active: true },
        create: true, edit: true, options: [],
      },
      {
        field: { code: 'ext_read', name: '历史编号', kind: 'TEXT', anchor: 'name', searchable: true, inList: true, active: true },
        create: false, edit: false, options: [],
      },
    ];
    const form = setup(() => useCatalogEditor(resource, fields, vi.fn(), design));
    const validate = vi.fn().mockResolvedValue({});
    form.formRef.value = { validateFields: validate } as unknown as FormInstance;
    return { form, design, validate };
  }

  it('历史档案单改动态字段时跳过固定校验，显式清空只提交有权字段', async () => {
    api.queryDetail.mockResolvedValue({ data: { ...row, extensions: { ext_number: ['9'], ext_read: ['旧'] } } });
    const { form, design, validate } = editor();
    await form.showModal(row);
    design.values.value.ext_read = ['不可提交'];
    expect(form.dirty.value).toBe(false);
    design.values.value.ext_number = [];
    expect(form.dirty.value).toBe(true);
    expect(form.onlyExtensions.value).toBe(true);
    await form.save();
    expect(validate).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledWith({ id: '10', version: 2, extensions: { ext_number: [] } });
  });

  it('同时修改物料名称时保留固定校验并提交数值零', async () => {
    const { form, design, validate } = editor();
    await form.showModal(row);
    design.values.value.ext_number = ['0'];
    form.draft.value.name = '新名称';
    expect(form.onlyExtensions.value).toBe(false);
    await form.save();
    expect(validate).toHaveBeenCalledOnce();
    expect(api.update).toHaveBeenCalledWith({ id: '10', version: 2, name: '新名称', extensions: { ext_number: ['0'] } });
  });

  it('新增时保持原校验并按字符串提交高精度小数', async () => {
    const { form, design, validate } = editor();
    await form.showModal();
    design.values.value.ext_number = ['0.00000011'];
    design.values.value.ext_read = ['不可提交'];
    expect(form.onlyExtensions.value).toBe(false);
    await form.save();
    expect(validate).toHaveBeenCalledOnce();
    expect(api.create).toHaveBeenCalledWith({ extensions: { ext_number: ['0.00000011'] } });
  });

  it('保存回显的停用行仅携带行键与可编辑列，复制不带原货位', async () => {
    denied.add(resource + '.locationColorCode');
    const form = setup(() => useCatalogEditor(resource, fields, vi.fn()));
    form.formRef.value = { validateFields: vi.fn().mockResolvedValue({}) } as unknown as FormInstance;
    await form.showModal(row);
    expect(form.draft.value.locations).toEqual([line]);
    form.draft.value.locations = [{ ...line, locationId: '12' }];
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: '10', version: 2, locations: [{ id: '8', specName: '20 cm', locationId: '12' }] });
    await form.showModal(undefined, row);
    expect(form.draft.value.locations).toBeUndefined();
  });

  it('筛选、导出与重置使用同一条件，来源或组列失权时撤下汇总', async () => {
    const page = setup(() => useCatalogTable(resource, columns));
    expect(page.columns.value.some((col) => col.dataIndex === 'locationNames')).toBe(true);
    page.query.locationName = '东区';
    await page.search();
    expect(api.queryPage).toHaveBeenCalledWith(expect.objectContaining({ locationName: '东区' }));
    expect(page.appliedQuery().locationName).toBe('东区');
    denied.add('basic:location:query');
    expect(page.appliedQuery().locationName).toBeUndefined();
    expect(page.query.locationName).toBeUndefined();
    denied.clear();
    page.query.locationName = '西区';
    await page.search();
    await page.reset();
    expect(page.appliedQuery().locationName).toBeUndefined();
    for (const key of [resource + '.locations', resource + '.locationId', 'basicLocation.name', 'basic:warehouse:query', 'basic:location:query']) {
      denied.add(key);
      expect(page.view('locations')).toBe(false);
      expect(page.view('locationNames')).toBe(false);
      denied.clear();
    }
  });
});
