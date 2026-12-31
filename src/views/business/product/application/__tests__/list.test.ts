import { createSSRApp, h, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it, vi } from 'vitest';
import { container } from '/@/test-utils/renderer';
import List from '/@/views/business/product/application/list.vue';

const access = vi.hoisted(() => ({ item: true, field: true, stage: true, ready: true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: false,
    hasPermission: (key: string) => key === 'product:item:query' ? access.item : key === 'product:item:queryFormalItem' ? access.stage : key === 'product:application:query',
    canViewField: () => false, canEditField: () => false,
  }),
}));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: {} }));
vi.mock('/@/components/business/product/catalog', async () => {
  const { useUserStore } = await import('/@/store/modules/system/user');
  return {
    useCatalogTable: () => ({
      user: { ...useUserStore(), permissionsReady: access.ready }, view: (key: string) => key === 'itemId' && access.field,
      query: { pageNum: 1, pageSize: 20 }, columns: ref([]), displayRows: ref([]), refresh: vi.fn(),
      locked: ref(false), list: { selected: [], targets: [], table: {} },
    }),
  };
});
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: () => null }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/dict-label/index.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/product/application/form.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/product/item/form.vue', async () => {
  const { useDesign } = await import('/@/components/business/design/page-design');
  // 原款号表单在 setup 即读取注入，不能等打开弹窗后才提供，且不能拿到申请设计。
  return { default: { setup() {
    const design = useDesign();
    return () => h('span', { 'data-preview': design.resource });
  } } };
});

describe('款号申请列表与原款号回查', () => {
  it.each([
    [true, true, true, true, true],
    [false, true, true, true, false],
    [true, false, true, true, false],
    [true, true, false, true, false],
    [true, true, true, false, false],
  ])(
    '查询权 %s，目标字段权 %s，款类查询权 %s，就绪 %s，挂载回查表单 %s', async (item, field, stage, ready, expected) => {
      Object.assign(access, { item, field, stage, ready });
      const app = createSSRApp(List);
      for (const name of ['form', 'form-item', 'input', 'button', 'row', 'space', 'pagination', 'card', 'modal', 'alert', 'result', 'tag']) {
        app.component('a-' + name, container(name));
      }
      for (const icon of ['SearchOutlined', 'ReloadOutlined', 'PlusOutlined']) app.component(icon, container('i'));
      const html = await renderToString(app);
      expect(html.includes('data-preview="productItem"')).toBe(expected);
    });
});
