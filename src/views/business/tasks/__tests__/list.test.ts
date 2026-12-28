import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';
import Approval from '../components/task-approval.vue';

const mock = vi.hoisted(() => ({
  page: vi.fn(),
  orders: vi.fn(),
  exportExcel: vi.fn(),
  open: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  route: { path: '/business/tasks/list', query: {} as Record<string, string> },
  denied: new Set<string>(),
}));
vi.mock('vue-router', () => ({ useRoute: () => mock.route, useRouter: () => ({ replace: mock.replace, push: mock.push }) }));
vi.mock('/@/api/business/tasks/tasks-api', () => ({ taskApi: { page: mock.page, exportExcel: mock.exportExcel } }));
vi.mock('/@/api/business/order/order-api', () => ({ orderApi: () => ({ page: mock.orders }) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    id: '9',
    permissionsReady: true,
    hasPermission: (key: string) => !mock.denied.has(key),
    canEditField: () => true,
    canViewField: (resource: string, key: string) => !mock.denied.has(resource + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { warning: vi.fn() }, Modal: {} }));
vi.mock('@ant-design/icons-vue', () => ({
  DownOutlined: () => null,
  UpOutlined: () => null,
  SearchOutlined: () => null,
  ReloadOutlined: () => null,
  PlusOutlined: () => null,
  DownloadOutlined: () => null,
}));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ searchable: ref([]), activeCount: ref(0), filters: ref({}), schema: ref() }),
}));
vi.mock('/@/components/business/design/modules', () => ({ modules: { productionOrder: { path: '/business/order/production-order/list' } } }));
vi.mock('/@/components/business/product/usage-link', () => ({ useUsageLink: vi.fn() }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: container('defaults') }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: container('company') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('source') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('../form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ showModal: mock.open });
      return () => h('editor', ctx.attrs);
    },
  }),
}));

for (const [view, path] of [
  [List, '../list.vue'],
  [Approval, '../components/task-approval.vue'],
] as const) {
  const component = view as unknown as Record<string, unknown>;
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
const id = '9007199254740993123';
const row = { id, number: 'RW1', mine: true, manageable: false, status: 'PENDING', version: 0 };
let cleanup: (() => void) | undefined;
async function mount() {
  const app = renderer.createApp(List);
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'tabs',
    'tab-pane',
    'form',
    'row',
    'form-item',
    'radio-group',
    'radio-button',
    'input',
    'range-picker',
    'checkbox',
    'space',
    'button',
    'card',
    'alert',
    'empty',
    'tag',
    'pagination',
    'modal',
    'list',
    'list-item',
  ])
    app.component('a-' + name, container(name));
  app.directive('privilege', {});
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  return { root, find: (name: string) => all(root).find((el) => el.type === name)!.props };
}
beforeEach(() => {
  mock.denied.clear();
  mock.route.query = {};
  mock.page.mockResolvedValue({ data: { list: [row], total: 1 } });
  mock.orders.mockResolvedValue({ data: { list: [{ id, orderNo: 'MO1', status: 'DRAFT' }], total: 1 } });
});
afterEach(() => {
  cleanup?.();
  vi.clearAllMocks();
});

describe('订单任务列表', () => {
  it('无指派权时不请求来源候选；消息按主键定位且不带入筛选', async () => {
    mock.denied.add('order:task:assign');
    mock.denied.add('order:productionorder:approve');
    mock.route.query = { taskId: id };
    const { root } = await mount();
    expect(all(root).some((node) => ['source', 'tabs'].includes(node.type))).toBe(false);
    expect(content(root)).not.toContain('新建');
    expect(mock.open).toHaveBeenCalledWith(id);
    expect(mock.replace).toHaveBeenCalledOnce();
  });
  it('生产订单跳转限定来源；导出使用已应用日期、表头和动态筛选，重置后清除全部条件', async () => {
    mock.route.query = { productionId: id };
    const { root, find } = await mount();
    expect(mock.page).toHaveBeenLastCalledWith(expect.objectContaining({ productionId: id }));
    find('defaults').onApply({ status: 'PENDING' });
    await settle();
    expect(mock.page).toHaveBeenLastCalledWith(expect.objectContaining({ productionId: id, status: 'PENDING' }));
    find('filters').onChange('{"ext_1":["A"]}');
    const query = find('table').query;
    query.headerFilters = [
      { field: 'title', value: '首件' },
      { field: 'status', value: '待接收' },
    ];
    find('range-picker').onChange(null, ['2026-12-20', '2026-12-31']);
    await settle();
    query.headerFilters[0].value = '待查询';
    find('filters').onChange('{}');
    await click(root, '导出');
    expect(mock.exportExcel).toHaveBeenCalledWith(
      expect.objectContaining({
        productionId: id,
        headerFilters: [
          { field: 'title', value: '首件' },
          { field: 'status', value: '待接收' },
        ],
        extensionFilter: '{"ext_1":["A"]}',
        dueStart: '2026-12-20',
        dueEnd: '2026-12-31',
      })
    );
    await click(root, '重置');
    expect(mock.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ productionId: undefined, headerFilters: undefined, extensionFilter: undefined })
    );
  });
  it('审批待办限定可审核草稿，原单跳转不直接执行审核', async () => {
    const { root, find } = await mount();
    find('tabs')['onUpdate:activeKey']('approval');
    await settle();
    expect(mock.orders).toHaveBeenCalledWith(expect.objectContaining({ status: 'DRAFT', approvalOnly: true }));
    find('table').rowSelection.onChange([id]);
    await settle();
    await click(root, '打开原单');
    expect(mock.push).toHaveBeenCalledWith({ path: '/business/order/production-order/list', query: { usageId: id } });
  });
});
