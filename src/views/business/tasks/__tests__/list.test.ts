import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanyTools, TableOperator } from '/@/test-utils/reference-layout';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';
import Approval from '../components/task-approval.vue';
import ApprovalPanel from '../components/approval-panel.vue';
import TaskStock from '../components/task-stock.vue';
import ReferenceValues from '/@/components/business/design/reference-values.vue';
import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
import type { Task } from '/@/api/business/tasks/tasks-model';
import { PAGE_SIZE } from '/@/constants/common-const';

const mock = vi.hoisted(() => ({
  page: vi.fn(),
  orders: vi.fn(),
  orderSource: vi.fn(),
  batch: vi.fn(),
  approval: vi.fn(),
  exportExcel: vi.fn(),
  open: vi.fn(),
  receipt: vi.fn(),
  warehouses: vi.fn(),
  references: vi.fn(),
  dynamicResources: new Set<string>(),
  openStock: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  route: { path: '/business/tasks/list', query: {} as Record<string, string> },
  denied: new Set<string>(),
}));
vi.mock('vue-router', () => ({ useRoute: () => mock.route, useRouter: () => ({ replace: mock.replace, push: mock.push }) }));
vi.mock('/@/lib/axios', () => ({ getRequest: mock.references }));
vi.mock('/@/api/business/tasks/tasks-api', () => ({
  taskApi: { page: mock.page, exportExcel: mock.exportExcel, batch: mock.batch, approval: mock.approval, receipt: mock.receipt, warehouses: mock.warehouses },
}));
vi.mock('/@/api/business/basic/warehouse/warehouse-api', () => ({
  warehouseApi: { queryTree: async () => ({ data: ['10', '11', '12'].map((id) => ({ id, code: 'W' + id, name: '成品仓' + id })) }) },
}));
vi.mock('/@/components/business/notice/access', () => ({ useAccess: () => ({ can: () => false }) }));
vi.mock('/@/api/business/stock/stock-api', () => ({
  can: () => true, canWrite: () => true, canUseSource: () => true, canView: () => true, configs: { selfin: { required: [] } },
}));
vi.mock('/@/components/business/stock/form.vue', () => ({
  default: defineComponent({
    setup(_, { expose, attrs }) {
      const visible = ref(false);
      expose({ visible, open() { visible.value = true; mock.openStock(); } });
      return () => visible.value ? h('receipt', attrs) : null;
    },
  }),
}));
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
vi.mock('/@/lib/session-response', async (importOriginal) => ({
  ...(await importOriginal<typeof import('/@/lib/session-response')>()),
  captureSession: () => ({}),
  isCurrentSession: () => true,
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    id: '9',
    permissionsReady: true,
    dynamicResources: mock.dynamicResources,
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
vi.mock('/@/components/business/product/usage-link', () => ({ useUsageLink: vi.fn() }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: container('defaults') }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: CompanyTools }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('source') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { slots }) {
      return () => h('panel', [...(slots.default?.() || []), ...(slots.footer?.({ close: vi.fn() }) || [])]);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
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
  [TaskStock, '../components/task-stock.vue'],
  [ReferenceValues, '../../../../components/business/design/reference-values.vue'],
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
    'spin',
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
  app.component('a-tree-select', defineComponent({
    setup(_, { attrs, slots }) {
      return () => h('tree-select', attrs, ((attrs.treeData ?? attrs['tree-data']) as object[]).map((option) => slots.title?.(option)));
    },
  }));
  app.directive('privilege', {});
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  return { root, find: (name: string) => all(root).find((el) => el.type === name)!.props };
}
beforeEach(() => {
  mock.denied.clear();
  mock.dynamicResources.clear();
  mock.references.mockImplementation(async (path: string, query: { ids?: string }) => ({
    data: {
      columns: [{ code: 'ext_99', label: '来源信息' }],
      rows: (query.ids?.split(',') ?? []).map((key) => ({ id: key, values: { ext_99: path.split('/')[3] + '-' + key } })),
    },
  }));
  mock.route.query = {};
  mock.page.mockResolvedValue({ data: { list: [row], total: 1 } });
  mock.warehouses.mockResolvedValue({ data: [id] });
  mock.orders.mockResolvedValue({ data: { list: [{ id, orderNo: 'MO1', status: 'DRAFT' }], total: 1 } });
});
afterEach(() => {
  cleanup?.();
  vi.clearAllMocks();
});

describe('订单任务列表', () => {
  it('任务与仓库候选按各自主键批读动态字段，选中后保留原标签和提交主键', async () => {
    mock.dynamicResources.add('productionOrder');
    mock.dynamicResources.add('basicWarehouse');
    const task = { ...row, status: 'PENDING' as const, manageable: true, productionId: '50', warehouseId: '10' };
    mock.page.mockResolvedValue({ data: { list: [task], total: 1 } });
    const { root, find } = await mount();
    await settle();
    const fields = (find('table').columns as ReferenceColumn<Task>[]).filter((column) => column.reference);
    expect(fields.map((field) => field.companyDisplay(task))).toEqual(['productionOrder-50', 'basicWarehouse-10']);
    expect(fields[0].companyDisplay({ ...task, productionId: undefined, productionNo: '50' })).toBe('—');
    find('table').rowSelection.onChange([id]);
    await settle();
    await click(root, '设置办理仓库');
    await settle();
    const tree = all(root).find((item) => item.type === 'tree-select')!;
    expect(mock.references).not.toHaveBeenCalledWith('/admin/pageFields/basicWarehouse/references', { view: 'list', ids: '10,11,12' });
    tree.props.onDropdownVisibleChange(true);
    await settle();
    await settle();
    expect(mock.references).toHaveBeenCalledWith('/admin/pageFields/basicWarehouse/references', { view: 'list', ids: '10,11,12' });
    expect(content(tree)).toContain('basicWarehouse-11');
    expect((tree.props.treeData ?? tree.props['tree-data'])[1]).toEqual({ value: '11', title: 'W11 · 成品仓11' });
    find('tree-select')['onUpdate:value']('11');
    tree.props.onDropdownVisibleChange(false);
    await settle();
    await settle();
    expect(mock.references).toHaveBeenCalledWith('/admin/pageFields/basicWarehouse/references', { view: 'detail', ids: '11' });
    expect(content(root)).toContain('basicWarehouse-11');
    expect(content(root)).not.toContain('basicWarehouse-12');
    mock.page.mockResolvedValue({ data: { list: [{ ...task, warehouseId: '11', version: 4 }], total: 1 } });
    await click(root, '保存');
    expect(mock.warehouses).toHaveBeenCalledExactlyOnceWith([{ id, version: 0 }], '11');
  });
  it('任务无办理仓库查看权时，不请求仓库字段或借用生产单原键', async () => {
    mock.dynamicResources.add('basicWarehouse');
    mock.denied.add('orderTask.warehouseId');
    mock.page.mockResolvedValue({ data: { list: [{ ...row, productionId: '50', warehouseId: '10' }], total: 1 } });
    const { find } = await mount();
    await settle();
    expect(mock.references).not.toHaveBeenCalled();
    expect((find('table').columns as ReferenceColumn<Task>[]).some((column) => column.reference)).toBe(false);
  });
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
  it('办理仓库原框连续保存，第二次使用任务列表回读的真实版本', async () => {
    const initial = { ...row, manageable: true, productionId: '50', warehouseId: '10' };
    mock.page.mockResolvedValue({ data: { list: [initial], total: 1 } });
    const { root, find } = await mount();
    find('table').rowSelection.onChange([id]);
    await settle();
    await click(root, '设置办理仓库');
    expect(find('tree-select').value).toBe('10');
    for (const [next, before, version] of [['11', 0, 4], ['12', 4, 6]] as const) {
      mock.page.mockResolvedValue({ data: { list: [{ ...initial, warehouseId: next, version }], total: 1 } });
      find('tree-select')['onUpdate:value'](next);
      await settle();
      await click(root, '保存');
      expect(mock.warehouses).toHaveBeenLastCalledWith([{ id, version: before }], next);
      expect(find('tree-select').value).toBe(next);
      expect(find('table').rowSelection.selectedRowKeys).toEqual([id]);
      expect(all(root).find((item) => item.type === 'button' && content(item) === '保存')?.props.disabled).toBe(true);
    }
    expect(mock.warehouses).toHaveBeenCalledTimes(2);
  });
  it('仓库已保存但任务脱离筛选范围，原框提示核对且不再提交旧版本', async () => {
    mock.page.mockResolvedValue({ data: { list: [{ ...row, manageable: true, productionId: '50' }], total: 1 } });
    const { root, find } = await mount();
    find('table').rowSelection.onChange([id]);
    await settle();
    await click(root, '设置办理仓库');
    find('tree-select')['onUpdate:value']('11');
    await settle();
    mock.page.mockResolvedValue({ data: { list: [], total: 0 } });
    await click(root, '保存');
    expect(content(root)).toContain('办理仓库已保存');
    expect(find('tree-select').disabled).toBe(true);
    expect(mock.warehouses).toHaveBeenCalledTimes(1);
  });
  it('转成品入库后保存只刷新任务，不卸载已打开的入库单', async () => {
    const source = { productionId: '50', warehouseId: '11' };
    mock.page.mockResolvedValue({ data: { list: [{ ...row, ...source, manageable: true }], total: 1 } });
    mock.receipt.mockResolvedValueOnce({ data: { ...source, warehouseName: '成品仓', reports: [{}] } });
    const { root, find } = await mount();
    find('table').rowSelection.onChange([id]);
    await settle();
    await click(root, '转成品入库单');
    const receipt = find('receipt');
    mock.page.mockResolvedValue({ data: { list: [], total: 0 } });
    receipt.onSaved();
    await settle();
    expect(find('receipt')).toBe(receipt);
    expect(mock.openStock).toHaveBeenCalledTimes(1);
    expect(find('table').rowSelection.selectedRowKeys).toEqual([]);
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
  it('批量登记完成说明后原框显示核对结果，保留可见勾选且不重复办理', async () => {
    const selected = [{ ...row, status: 'ACCEPTED' }, { ...row, id: '23', version: 3, status: 'ACCEPTED' }];
    mock.page.mockResolvedValue({ data: { list: selected, total: 2 } });
    const { root, find } = await mount();
    find('table').rowSelection.onChange([id, '23']);
    await settle();
    await click(root, '批量完成');
    find('textarea')['onUpdate:value'](' 共用说明 ');
    mock.batch.mockResolvedValueOnce({ data: ['23', id] });
    mock.page.mockResolvedValue({ data: { list: selected.map((item) => ({ ...item, status: 'COMPLETED' })), total: 2 } });
    await settle();
    await find('modal').onOk();
    await settle();
    expect(content(root)).toContain('已完成 2 条任务');
    expect(find('table').rowSelection.selectedRowKeys).toEqual([id, '23']);
    await find('modal').onOk();
    expect(mock.batch).toHaveBeenCalledExactlyOnceWith('complete', { tasks: [{ id, version: 0 }, { id: '23', version: 3 }], result: '共用说明' });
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
  it('点击站内抄送进入抄送我的，仅查询有权的来源，不自动办理', async () => {
    mock.route.query = { copies: '1' };
    mock.denied.add('order:productionorder:approve');
    const { root } = await mount();
    await settle();
    expect(mock.orders).toHaveBeenCalledWith(expect.objectContaining({ copiedToMe: true }));
    expect(mock.orders.mock.lastCall?.[0].approvalOnly).toBeUndefined();
    expect(mock.open).not.toHaveBeenCalled();
    expect(mock.batch).not.toHaveBeenCalled();
    expect(content(root)).toContain('查看审批记录');
  });
  it.each([
    [{ copies: '1' }, 'tradeApproval.action'],
    [{ copies: '1' }, 'order:task:approval'],
    [{ copies: '2' }, ''],
    [{ copies: '1', taskId: id }, ''],
    [{ copies: '1', productionId: id }, ''],
  ] as const)('抄送失权或混入其他入口参数时不查抄送、不打开原单 %o %s', async (query, denied) => {
    mock.route.query = { ...query };
    if (denied) mock.denied.add(denied);
    await mount();
    await settle();
    expect(mock.orders).not.toHaveBeenCalled();
    expect(mock.open).not.toHaveBeenCalled();
  });
  it('没有原单审核权也可查阅本人已结案抄送，抄送列表不进入办理模式', async () => {
    mock.dynamicResources.add('productionOrder');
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
    await settle();
    expect(mock.approval).toHaveBeenCalledWith(id);
    const panel = all(root).find((el) => el.type === 'panel')!;
    expect(mock.references).toHaveBeenCalledWith('/admin/pageFields/productionOrder/references', { view: 'detail', ids: id });
    expect(content(panel)).toContain('productionOrder-' + id);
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
