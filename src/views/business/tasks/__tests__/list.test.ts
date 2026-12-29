import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';
import Approval from '../components/task-approval.vue';
import ApprovalPanel from '../components/approval-panel.vue';
import { PAGE_SIZE } from '/@/constants/common-const';

const mock = vi.hoisted(() => ({
  page: vi.fn(),
  orders: vi.fn(),
  orderSource: vi.fn(),
  batch: vi.fn(),
  approval: vi.fn(),
  exportExcel: vi.fn(),
  open: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  route: { path: '/business/tasks/list', query: {} as Record<string, string> },
  denied: new Set<string>(),
}));
vi.mock('vue-router', () => ({ useRoute: () => mock.route, useRouter: () => ({ replace: mock.replace, push: mock.push }) }));
vi.mock('/@/api/business/tasks/tasks-api', () => ({ taskApi: { page: mock.page, exportExcel: mock.exportExcel, batch: mock.batch, approval: mock.approval } }));
vi.mock('/@/api/business/order/order-api', () => ({
  kinds: {
    productionOrder: { title: '生产订单' },
    fabricPurchase: { title: '面料采购单' },
    accessoryPurchase: { title: '辅料采购单' },
    fabricRequisition: { title: '面料申购单' },
    accessoryRequisition: { title: '辅料申购单' },
  },
  workflow: () => ({ statusNames: { APPROVED: '待财审', CLOSED: '已结案' } }),
  orderApi: (kind: string) => {
    mock.orderSource(kind);
    return { page: mock.orders };
  },
}));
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
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { warning: vi.fn(), success: vi.fn() }, Modal: {} }));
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
vi.mock('/@/components/business/design/modules', () => ({
  modules: { productionOrder: { path: '/business/order/production-order/list' }, fabricPurchase: { path: '/business/order/fabric-purchase/list' } },
}));
vi.mock('/@/components/business/product/usage-link', () => ({ useUsageLink: vi.fn() }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: container('defaults') }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: container('company') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('source') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { slots }) {
      return () => h('panel', [...(slots.default?.() || []), ...(slots.footer?.({ close: vi.fn() }) || [])]);
    },
  }),
}));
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
  [ApprovalPanel, '../components/approval-panel.vue'],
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
    'select',
    'textarea',
    'range-picker',
    'checkbox',
    'space',
    'button',
    'card',
    'alert',
    'empty',
    'divider',
    'timeline',
    'timeline-item',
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
  it('本人逾期提醒只读本人范围，点击清除之前的来源、日期与表头条件', async () => {
    mock.route.query = { productionId: id };
    const { root, find } = await mount();
    expect(mock.page).toHaveBeenCalledWith({ pageNum: 1, pageSize: PAGE_SIZE, mine: true, overdue: true });
    find('range-picker').onChange(null, ['2026-12-20', '2026-12-31']);
    await settle();
    find('table').query.headerFilters = [{ field: 'number', value: 'RW1' }];
    await click(root, '本人逾期 1 条');
    const params = mock.page.mock.lastCall?.[0];
    expect(params).toMatchObject({ mine: true, overdue: true, productionId: undefined, headerFilters: undefined });
    expect(params.dueStart).toBeUndefined();
    expect(params.dueEnd).toBeUndefined();
  });
  it('失去截止日期权时不查询也不展示逾期提醒', async () => {
    mock.denied.add('orderTask.dueDate');
    const { root } = await mount();
    expect(mock.page.mock.calls.some(([params]) => params.overdue)).toBe(false);
    expect(content(root)).not.toContain('本人逾期');
  });
  it('无指派权时不请求来源候选；消息按主键定位且不带入筛选', async () => {
    mock.denied.add('order:task:assign');
    mock.denied.add('order:task:approval');
    for (const kind of ['productionorder', 'fabricpurchase', 'accessorypurchase', 'fabricrequisition', 'accessoryrequisition'])
      mock.denied.add('order:' + kind + ':approve');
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
  it('批量接收确认数量，连点只执行一次，成功后刷新并清空勾选', async () => {
    mock.page.mockResolvedValue({ data: { list: [row, { ...row, id: '20', version: 2 }], total: 2 } });
    const { root, find } = await mount();
    find('table').rowSelection.onChange([id, '20']);
    await settle();
    await click(root, '批量接收');
    expect(content(root)).toContain('已选的 2 条任务');
    const onOk = find('modal').onOk;
    await Promise.all([onOk(), onOk()]);
    await settle();
    expect(mock.batch).toHaveBeenCalledExactlyOnceWith('receive', {
      tasks: [
        { id, version: 0 },
        { id: '20', version: 2 },
      ],
    });
    expect(find('table').rowSelection.selectedRowKeys).toEqual([]);
  });
  it('缺生产审核权限仍可办理采购，跨来源时清空搜索、表头和选择', async () => {
    mock.denied.add('order:productionorder:approve');
    const { root, find } = await mount();
    find('tabs')['onUpdate:activeKey']('approval');
    await settle();
    expect(mock.orderSource).toHaveBeenLastCalledWith('fabricRequisition');
    expect(find('select').options).toHaveLength(4);
    expect(find('company').module).toBe('fabricRequisition');
    const requisitionTable = find('operator')['table-id'];
    find('filters').onChange('{"ext_1":["A"]}');
    find('form').onFinish();
    await settle();
    expect(mock.orders).toHaveBeenLastCalledWith(expect.objectContaining({ extensionFilter: '{"ext_1":["A"]}' }));
    find('table').rowSelection.onChange([id]);
    find('table').query.keyword = '旧单号';
    find('table').query.headerFilters = [{ field: 'orderNo', value: '旧条件' }];
    find('select')['onUpdate:value']('fabricPurchase');
    await settle();
    expect(mock.orderSource).toHaveBeenLastCalledWith('fabricPurchase');
    expect(find('company').module).toBe('fabricPurchase');
    expect(find('operator')['table-id']).not.toBe(requisitionTable);
    expect(mock.orders).toHaveBeenLastCalledWith(expect.objectContaining({ extensionFilter: undefined }));
    expect(mock.orders).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '', headerFilters: undefined, approvalOnly: true }));
    expect(find('table').rowSelection.selectedRowKeys).toEqual([]);
    find('table').rowSelection.onChange([id]);
    await settle();
    await click(root, '打开原单');
    expect(mock.push).toHaveBeenCalledWith({ path: '/business/order/fabric-purchase/list', query: { usageId: id } });
  });
  it('没有原单审核权也可查阅本人已结案抄送，抄送列表不进入办理模式', async () => {
    mock.denied.add('order:productionorder:approve');
    mock.denied.add('order:fabricpurchase:query');
    mock.orders.mockResolvedValue({ data: { list: [{ id, version: 2, orderNo: 'MO1', status: 'CLOSED' }], total: 1 } });
    mock.approval.mockResolvedValue({ data: { version: 2, revision: 1, pending: true, records: [{ revision: 1, action: 'COPY' }] } });
    const { root, find } = await mount();
    find('tabs')['onUpdate:activeKey']('copies');
    await settle();
    expect(mock.orderSource).toHaveBeenLastCalledWith('productionOrder');
    expect(find('select').options).toHaveLength(4);
    const scope = mock.orders.mock.lastCall?.[0];
    expect(scope.copiedToMe).toBe(true);
    expect(scope.approvalOnly).toBeUndefined();
    expect(scope.status).toBeUndefined();
    find('table').rowSelection.onChange([id]);
    await settle();
    await click(root, '打开原单');
    expect(mock.push).toHaveBeenCalledWith({ path: '/business/order/production-order/list', query: { usageId: id } });
    await click(root, '查看审批记录');
    expect(mock.approval).toHaveBeenCalledWith(id);
    const panel = all(root).find((el) => el.type === 'panel')!;
    expect(content(panel)).toContain('已抄送');
    expect(content(panel)).not.toContain('同意');
    expect(content(panel)).not.toContain('驳回');
    expect(find('select').disabled).toBe(true);
  });
  it('无审批记录权限不能发起抄送查询，待办仍按原单授权过滤', async () => {
    mock.denied.add('tradeApproval.action');
    const { find } = await mount();
    find('tabs')['onUpdate:activeKey']('copies');
    await settle();
    expect(mock.orders).not.toHaveBeenCalled();
    find('tabs')['onUpdate:activeKey']('approval');
    await settle();
    expect(mock.orders).toHaveBeenLastCalledWith(expect.objectContaining({ approvalOnly: true }));
    expect(mock.orders.mock.lastCall?.[0].copiedToMe).toBeUndefined();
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
