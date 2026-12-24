/**
 * 面辅料货位的查询与表单权限。
 * @author lzl
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { h, reactive } from 'vue';
import type { FormInstance } from 'ant-design-vue';
import { renderer, node } from '/@/test-utils/renderer';
import { useCatalogEditor, useCatalogTable } from '/@/components/business/product/catalog';
import { columns, fields } from '/@/constants/business/material/item/item-const';

const api = vi.hoisted(() => ({ queryDetail: vi.fn(), queryPage: vi.fn(), update: vi.fn() }));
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
