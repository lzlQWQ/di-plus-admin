import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { defineComponent, h, ssrContextKey, reactive } from 'vue';
import * as runtime from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { access, canTrack, formatted, queryFor, trackPath, type TrackRow } from '/@/api/business/track/track-model';
import List from '../list.vue';
import Detail from '../form.vue';
import TaskProgress from '../components/task-progress.vue';
import SelfReceipts from '../components/self-receipts.vue';

const api = vi.hoisted(() => ({ page: vi.fn(), detail: vi.fn(), exportExcel: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('/@/api/business/track/track-api', () => ({ trackApi: api }));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: () => null }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn() }));
const tasks = vi.hoisted(() => vi.fn());
vi.mock('/@/api/business/tasks/tasks-api', () => ({ taskApi: { page: tasks } }));
vi.mock('/@/api/business/order/order-api', () => ({ statusNames: { CLOSED: '已结案' } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('@ant-design/icons-vue', () => ({
  ArrowLeftOutlined: () => null,
  ReloadOutlined: () => null,
  SearchOutlined: () => null,
  DownloadOutlined: () => null,
}));
vi.mock('/@/components/business/design/source-filter.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, expose }) {
      expose({
        columns: [{ dataIndex: 'sample', title: '来源动态列', headerFilterGroup: 'productionOrder' }],
        fields: [{ field: { code: 'sample', name: '来源动态列' } }],
        display: (key: string, row: TrackRow) => row.extensions?.[key]?.[0],
      });
      return () => h('source-filter', attrs);
    },
  }),
}));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('flag', attrs),
  }),
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('operator', attrs),
  }),
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('vue-router', () => ({ useRouter: () => api, useRoute: () => route }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: attrs.onClose })] : []),
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () => {
        const rows = (attrs.dataSource || attrs['data-source']) as Record<string, unknown>[];
        const columns = attrs.columns as { dataIndex: string }[];
        return h(
          'table',
          attrs,
          rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column, text: record[column.dataIndex] })))
        );
      },
  }),
}));

const route = reactive({ path: trackPath, query: {} as { orderId?: string | string[] | null } });
const denied = reactive(new Set<string>());
const user = reactive({
  permissionsReady: true,
  permissionVersion: 0,
  hasPermission: (code: string) => !denied.has(code),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
});
function client(component: unknown, path: string) {
  const target = component as Record<string, unknown>;
  if (target.render || !target.ssrRender) return;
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
  target.render = new Function('Vue', rendered.code)(runtime);
}
client(List, '../list.vue');
client(Detail, '../form.vue');
client(TaskProgress, '../components/task-progress.vue');
client(SelfReceipts, '../components/self-receipts.vue');
const orderId = '9007199254741998';
const order: TrackRow = {
  id: orderId,
  orderId,
  orderNo: 'MO-0001',
  status: 'APPROVED',
  quantity: '3.00000000',
  completionRate: '12.30000000',
  pendingQty: '0.00000011',
  ready: false,
  extensions: { sample: ['IP-测试'] },
};
const first = { ...order, id: '9007199254741999', po: '海外', size: 'M', color: '白', completed: false };
const second = { ...order, id: '9007199254742000', po: '淘宝', size: 'M', color: '白', completed: true };
const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.resetAllMocks();
  denied.clear();
  route.query = {};
  api.page.mockImplementation(({ split }) => ({ data: { total: 200, list: split ? [first, second] : [order] } }));
  api.detail.mockResolvedValue({
    data: {
      ...order,
      lines: [first, second],
      materials: [
        { id: '2:2', productionLineId: second.id, itemName: '辅料', usageName: '领口', ready: true, shortageQty: '0' },
        { id: '1:1', productionLineId: first.id, itemName: '面料', usageName: '身片', availableSets: '3', ready: false, shortageQty: '0.00000001' },
        { id: '3:1', itemName: '受限' },
      ],
    },
  });
});
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));
async function mount() {
  const app = renderer.createApp(List);
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'spin',
    'row',
    'form',
    'form-item',
    'button',
    'space',
    'tag',
    'radio-group',
    'radio-button',
    'input',
    'alert',
    'empty',
    'checkbox',
    'range-picker',
    'select',
    'card',
    'tabs',
    'tab-pane',
    'pagination',
  ])
    app.component('a-' + name, container('a-' + name));
  const root = node('root');
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type)!;
  const mode = async (value: boolean | 'factory' | 'sku') => {
    const el = find('a-radio-group').props;
    el['onUpdate:value'](value);
    el.onChange();
    await settle();
  };
  return { find, root, mode };
}

it('订单明细-SKU 展示已选条码与未记录行，切回分色分码不保留规格条件', async () => {
  const { root, mode } = await mount();
  api.page.mockResolvedValueOnce({ data: { total: 2, list: [
    { ...first, skuId: '9007199254740994', skuBarcode: '0000123', skuRecorded: true },
    { ...second, skuRecorded: false, salesSkuBarcode: 'SALE-0008' },
  ] } });
  await mode('sku');
  expect(api.page.mock.lastCall?.[0]).toMatchObject({ split: true, skuDetail: true });
  expect(content(root)).toContain('0000123');
  expect(content(root)).toContain('未记录 SKU');
  expect(content(root)).toContain('SALE-0008');
  await mode(true);
  expect(api.page.mock.lastCall?.[0].skuDetail).toBeUndefined();
  expect(content(root)).not.toContain('0000123');
  expect(content(root)).not.toContain('SALE-0008');
});

it('来源销售规格只跟随真实销售授权，撤权时移除条件并保留独立订单选定栏', () => {
  const { view } = access(user, () => true);
  const q = { pageNum: 1, pageSize: 20, split: true, skuDetail: true,
    headerSort: { field: 'salesSkuBarcode', asc: true },
    headerFilters: [{ field: 'salesSkuBarcode', value: 'SALE-0008' }] };
  expect(view('salesSkuBarcode')).toBe(true);
  expect(queryFor(q, view)).toMatchObject(q);
  for (const key of ['sales:order:query', 'salesOrder.lines', 'salesOrder.skuId']) {
    denied.add(key);
    expect(view('salesSkuBarcode')).toBe(false);
    expect(view('skuBarcode')).toBe(true);
    expect(queryFor(q, view).headerSort).toBeUndefined();
    expect(queryFor(q, view).headerFilters).toEqual([]);
    denied.delete(key);
  }
});

it('销售规格权限单独撤回重授，旧筛选和迟到的销售条码不能进入新进度页', async () => {
  const { root, mode, find } = await mount();
  const show = (barcode: string) => ({ data: { total: 1, list: [
    { ...first, skuBarcode: '0000123', skuRecorded: true, salesSkuBarcode: barcode },
  ] } });
  api.page.mockResolvedValueOnce(show('SALE-0008'));
  await mode('sku');
  expect(content(root)).toContain('SALE-0008');
  expect(find('a-input').props.placeholder).toContain('来源销售规格');
  find('a-input').props['onUpdate:value']('SALE-0008');
  let finish!: (value: unknown) => void;
  api.page.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  find('a-form').props.onFinish();
  expect(api.page.mock.lastCall?.[0].keyword).toBe('SALE-0008');
  denied.add('salesOrder.skuId');
  await settle();
  expect(content(root)).not.toContain('SALE-0008');
  expect(api.page.mock.lastCall?.[0].keyword).toBeUndefined();
  api.page.mockResolvedValueOnce(show('SALE-HIDDEN'));
  await mode('sku');
  expect(content(root)).toContain('0000123');
  expect(content(root)).not.toContain('SALE-HIDDEN');
  expect(find('a-input').props.placeholder).not.toContain('来源销售规格');
  denied.delete('salesOrder.skuId');
  await settle();
  api.page.mockResolvedValueOnce(show('SALE-NEW'));
  await mode('sku');
  finish(show('SALE-OLD'));
  await settle();
  expect(content(root)).toContain('SALE-NEW');
  expect(content(root)).not.toContain('SALE-OLD');
  expect(api.page.mock.lastCall?.[0].keyword).toBeUndefined();
});

it('允许 150 字符完整条码查询，切回普通进度不得截断后沿用', async () => {
  const { mode, find } = await mount();
  const barcode = '0'.repeat(149) + '8';
  await mode('sku');
  expect(find('a-input').props.maxlength).toBe(150);
  find('a-input').props['onUpdate:value'](barcode);
  find('a-form').props.onFinish();
  await settle();
  expect(api.page.mock.lastCall?.[0].keyword).toBe(barcode);
  await mode(true);
  expect(find('a-input').props.maxlength).toBe(120);
  expect(api.page.mock.lastCall?.[0].keyword).toBeUndefined();
});

it('订单规格查询及导出使用原单和条码交集，撤权后清除筛选、排序和模式', () => {
  const view = access(user, () => true).view;
  const input = { pageNum: 1, pageSize: 20, split: true, skuDetail: true, headerSort: { field: 'skuBarcode', asc: true },
    headerFilters: [{ field: 'price', value: '10' }, { field: 'skuBarcode', value: '0001' }] };
  expect(queryFor(input, view)).toMatchObject(input);
  denied.add('productionOrderLine.price');
  expect(queryFor(input, view).headerFilters).toHaveLength(1);
  denied.add('productBarcode.barcode');
  expect(view('skuBarcode')).toBe(false);
  const revoked = queryFor({ ...input, keyword: '0001' }, view);
  expect(revoked.keyword).toBeUndefined();
  expect(revoked.headerFilters).toEqual([]);
  expect(revoked.headerSort).toBeUndefined();
  expect(revoked.skuDetail).toBeUndefined();
  denied.clear();
  expect(queryFor({ ...input, byFactory: true }, view).skuDetail).toBeUndefined();
  expect(queryFor({ ...input, split: false }, view).headerFilters).toEqual([]);
});

it('独立备注筛选、排序只属于配码行，汇总不带来源备注条件', () => {
  const query = { pageNum: 1, pageSize: 20, split: true, noteFilter: '{"ext_1":["0"]}', noteSort: 'ext_1', noteAsc: false };
  expect(queryFor(query, access(user).view)).toMatchObject(query);
  expect(queryFor({ ...query, split: false }, access(user).view).noteSort).toBeUndefined();
  expect(queryFor({ ...query, byFactory: true }, access(user).view).noteFilter).toBeUndefined();
});
it('按厂汇总用工厂真实主键下钻，撤销工厂字段后不能借条件继续查看', async () => {
  const { find, mode } = await mount();
  api.page.mockResolvedValueOnce({ data: { total: 1, list: [{ id: '91230000000000001', factoryName: '甲厂', orderCount: 2 }] } });
  await mode('factory');
  expect(api.page.mock.lastCall?.[0].byFactory).toBe(true);
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(api.page.mock.lastCall?.[0].factoryId).toBe('91230000000000001');
  expect(api.page.mock.lastCall?.[0].byFactory).toBeUndefined();
  denied.add('partnerFactory.code');
  expect(access(user).view('factoryName')).toBe(false);
  expect(queryFor({ pageNum: 1, pageSize: 20, factoryId: orderId }, access(user).view).factoryId).toBeUndefined();
});
it('工序进度按原生产订单主键定位派工，裁剪工票不可见时不开放', async () => {
  const { find, root } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  await click(root, '工序进度');
  expect(api.push).toHaveBeenCalledWith({ path: '/business/dispatch/list', query: { productionId: orderId } });
  denied.add('cuttingPlan.ticketNo');
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(content(root)).not.toContain('工序进度');
});
it('任务明细只取当前订单，按原任务单号进入办理页', async () => {
  const { find, root } = await mount();
  tasks.mockResolvedValueOnce({ data: { total: 1, list: [{ id: '21', productionId: orderId, number: 'RW-01', nodeName: '裁剪', completedAt: '2026-12-30 09:00' }] } });
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('tasks');
  await settle();
  expect(tasks).toHaveBeenCalledWith(expect.objectContaining({ productionId: orderId }));
  expect(content(root)).toContain('2026-12-30 09:00');
  await all(root).find((item) => item.type === 'a' && content(item) === 'RW-01')!.props.onClick({ stopPropagation: vi.fn() });
  expect(api.push).toHaveBeenCalledWith({ path: '/business/tasks/list', query: { taskId: '21' } });
});
it('动态列排序参与完整结果及导出，移除排序后不恢复上次方向', async () => {
  const { root, find } = await mount();
  const table = find('table').props;
  table.query.headerSort = { field: 'sample', asc: false };
  table.onQueryChange();
  await settle();
  expect(api.page.mock.lastCall?.[0]).toMatchObject({ sourceSort: 'sample', sourceAsc: false, headerSort: undefined });
  await click(root, '导出');
  expect(api.exportExcel.mock.lastCall?.[0]).toMatchObject({ sourceSort: 'sample', sourceAsc: false });
  table.query.headerSort = undefined;
  table.onQueryChange();
  await settle();
  expect(api.page.mock.lastCall?.[0].sourceSort).toBeUndefined();
});
it('生产单入口仅允许已审、已财审和结案，丢失来源授权立即失效', () => {
  for (const status of ['APPROVED', 'FINANCED', 'CLOSED']) expect(canTrack({ id: orderId, status })).toBe(true);
  for (const status of ['DRAFT', 'CANCELLED', '']) expect(canTrack({ id: orderId, status })).toBe(false);
  expect(canTrack()).toBe(false);
  const rights = access(user);
  expect(rights.view('orderNo')).toBe(true);
  expect(rights.canExport()).toBe(true);
  denied.add('order:productionorder:export');
  expect(rights.canExport()).toBe(false);
  denied.delete('order:productionorder:export');
  denied.add('productionOrderLine.itemId');
  expect(rights.allowed()).toBe(false);
  expect(rights.canExport()).toBe(false);
});
it('衍生字段要求来源可见，提交时去掉撤权筛选、不匹配的表头和排序', () => {
  denied.add('productionOrder.totalQty');
  denied.add('orderTrackMaterial.suppliedQty');
  const rights = access(user);
  expect(rights.view('overdue')).toBe(false);
  expect(rights.view('pendingQty')).toBe(false);
  expect(rights.view('completionRate')).toBe(false);
  expect(rights.material('shortageQty')).toBe(false);
  expect(access(user, () => true).view('quantity')).toBe(true);
  const params = queryFor(
    {
      pageNum: 1,
      pageSize: 20,
      completed: false,
      ready: false,
      overdue: true,
      headerSort: { field: 'size', asc: true },
      headerFilters: [
        { field: 'color', value: '蓝' },
        { field: 'po', value: '海外' },
      ],
    },
    rights.view
  );
  expect(params.completed).toBeUndefined();
  expect(params.ready).toBeUndefined();
  expect(params.overdue).toBeUndefined();
  expect(params.headerSort).toBeUndefined();
  expect(params.headerFilters).toEqual([{ field: 'po', value: '海外' }]);
});
it('缺失、零值、文本编码及高精度分别处理', () => {
  expect(formatted('ready', undefined)).toBe('—');
  expect(formatted('ready', false)).toBe('未齐料');
  expect(formatted('stockInQty', '0.0000')).toBe('0');
  expect(formatted('itemCode', '00023')).toBe('00023');
  expect(formatted('pendingQty', '1.1E-7')).toBe('0.00000011');
});
it('已审核排产数量及日期各自复核排产字段，查询撤权两列均隐藏', () => {
  const rights = access(user);
  expect(rights.view('scheduledQty')).toBe(true);
  expect(rights.view('lastScheduledDate')).toBe(true);
  denied.add('orderTrack.scheduledQty');
  expect(rights.view('lastScheduledDate')).toBe(false);
  denied.delete('orderTrack.scheduledQty');
  denied.add('supplySchedule.bizDate');
  expect(rights.view('lastScheduledDate')).toBe(false);
  expect(rights.view('scheduledQty')).toBe(true);
  denied.add('supply:schedule:query');
  expect(rights.view('scheduledQty')).toBe(false);
  expect(rights.schedule()).toBe(false);
});
it('结案订单不提供物料计划，可按来源订单定位排产', async () => {
  api.detail.mockResolvedValueOnce({ data: { ...order, status: 'CLOSED' } });
  const { root, find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(content(find('panel'))).not.toContain('物料计划');
  await click(root, '查看排产');
  expect(api.push).toHaveBeenCalledWith({ path: '/business/supply/schedule/list', query: { orderId } });
  const rights = access(user);
  expect(rights.plan('FINANCED')).toBe(true);
  denied.add('orderTrack.status');
  expect(rights.plan('FINANCED')).toBe(false);
  denied.add('supplySchedule.productionId');
  expect(rights.schedule()).toBe(false);
});
it('按历史节点追踪时，明细和导出跟随已查询名称，逾期筛选不混用订单交期', async () => {
  const { root, find } = await mount();
  const name = all(root).find((item) => item.props['aria-label'] === '跟踪节点')!;
  const overdue = all(root).find((item) => item.type === 'a-checkbox' && content(item) === '仅节点逾期未完')!;
  name.props['onUpdate:value']('  裁剪 ');
  overdue.props['onUpdate:checked'](true);
  overdue.props.onChange();
  await settle();
  expect(api.page.mock.lastCall?.[0]).toMatchObject({ milestoneName: '裁剪', milestoneLate: true, overdue: undefined });
  name.props['onUpdate:value']('缝制');
  await click(root, '导出');
  expect(api.exportExcel.mock.lastCall?.[0]).toMatchObject({ milestoneName: '裁剪', milestoneLate: true });
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(api.detail).toHaveBeenCalledWith(orderId, '裁剪');
});

it('节点名称和逾期条件分别校验来源字段，失权后不回传', () => {
  const query = { pageNum: 1, pageSize: 20, milestoneName: '裁剪', milestoneLate: false };
  expect(queryFor(query, access(user).view)).toMatchObject(query);
  denied.add('productionOrderMilestone.plannedDate');
  expect(queryFor(query, access(user).view)).toMatchObject({ milestoneName: '裁剪', milestoneLate: undefined });
  denied.add('productionOrderMilestone.actualDate');
  expect(queryFor(query, access(user).view)).toMatchObject({ milestoneName: undefined, milestoneLate: undefined });
});

it('分色分码以单头读取详情，并按生产行反查 PO，不将缺权当缺料', async () => {
  const { root, find, mode } = await mount();
  expect(content(root)).toContain('12.3%');
  expect(content(root)).toContain('IP-测试');
  await mode(true);
  expect(api.page.mock.lastCall?.[0].split).toBe(true);
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(api.detail).toHaveBeenCalledWith(orderId, undefined);
  const panel = find('panel');
  expect(content(panel)).toContain('海外');
  find('a-tabs').props['onUpdate:activeKey']('materials');
  await settle();
  const checkbox = all(panel).find((el) => el.type === 'a-checkbox' && content(el) === '仅缺料')!;
  checkbox.props['onUpdate:checked'](true);
  await settle();
  expect(content(panel)).toContain('海外');
  expect(content(panel)).toContain('0.00000001');
  expect(content(panel)).not.toContain('淘宝');
  expect(content(panel)).not.toContain('受限');
  checkbox.props['onUpdate:checked'](false);
  const lineOnly = all(panel).find((el) => el.type === 'a-checkbox' && content(el) === '仅当前配码行')!;
  lineOnly.props['onUpdate:checked'](true);
  await settle();
  expect(content(panel)).toContain('海外');
  expect(content(panel)).not.toContain('淘宝');
  await click(root, '物料计划');
  expect(api.push).toHaveBeenCalledWith({ path: '/business/order/material-plan/list', query: { orderId } });
});
it('仅用可见的订单使用部位统计齐料，部位撤权后隐藏条件', async () => {
  const { find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('materials');
  await settle();
  const panel = find('panel');
  const usage = all(panel).find((el) => el.type === 'a-select' && el.props['aria-label'] === '使用部位')!;
  usage.props['onUpdate:value']('身片');
  await settle();
  expect(content(panel)).toContain('该部位已齐 0 / 1 项');
  expect(content(panel)).toContain('可齐套 3 件');
  denied.add('productionOrderBom.quantity');
  await settle();
  expect(content(panel)).not.toContain('可齐套 3 件');
  expect(content(panel)).not.toContain('领口');
  denied.add('materialPlanLine.usageName');
  await settle();
  expect(access(user).material('usageName')).toBe(false);
  expect(content(panel)).not.toContain('该部位已齐');
});
it('只读齐料明细筛选后不触发未保存提示，关闭和跳转均收起面板', async () => {
  const { root, find, mode } = await mount();
  await mode(true);
  for (const action of ['关闭', '查看生产订单']) {
    await find('a').props.onClick({ stopPropagation: vi.fn() });
    await settle();
    find('a-tabs').props['onUpdate:activeKey']('materials');
    await settle();
    const panel = find('panel');
    const checkbox = all(panel).find((el) => el.type === 'a-checkbox' && content(el) === '仅当前配码行')!;
    checkbox.props['onUpdate:checked'](true);
    await settle();
    expect(content(panel)).not.toContain('淘宝');
    expect(panel.props.dirty).toBe(false);
    await click(root, action);
    expect(find('panel').props.open).toBe(false);
  }
  expect(api.push).toHaveBeenCalledExactlyOnceWith({ path: '/business/order/production-order/list', query: { usageId: orderId } });
});
it('跳转新单时关闭旧详情，旧行的迟到响应不能泄漏到新单', async () => {
  const { find, root } = await mount();
  let resolve!: (value: unknown) => void;
  api.detail.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    })
  );
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  route.query = { orderId: '123' };
  await settle();
  resolve({ data: { ...order, lines: [{ ...first, po: '迟到明细' }] } });
  await settle();
  expect(api.page.mock.lastCall?.[0].orderId).toBe('123');
  expect(find('panel').props.open).toBe(false);
  expect(content(root)).not.toContain('迟到明细');
});
it('撤销来源款名后不加载报表，物料计划缺权不暴露齐料指标', () => {
  const rights = access(user);
  denied.add('order:materialplan:query');
  expect(rights.view('ready')).toBe(false);
  expect(rights.material('plannedQty')).toBe(false);
  expect(rights.plan('APPROVED')).toBe(false);
  denied.add('productItem.name');
  expect(rights.allowed()).toBe(false);
});
it('查询、换页、表头、动态筛选与导出复用已应用条件，重置保留来源和维度', async () => {
  route.query = { orderId };
  const { root, find, mode } = await mount();
  await mode(true);
  find('source-filter').props.onApply('{"sample":["IP"]}');
  find('a-range-picker').props.onChange(null, ['2026-01-01', '2026-02-15']);
  find('flag').props['onUpdate:value'](false);
  find('flag').props.onChange(false);
  await settle();
  find('a-pagination').props.onChange(2, find('a-pagination').props.pageSize);
  await settle();
  const table = find('table').props;
  table.query.headerSort = { field: 'size', asc: false };
  table.onQueryChange();
  await settle();
  find('a-input').props['onUpdate:value']('未查询的内容');
  await click(root, '导出');
  expect(api.exportExcel.mock.lastCall?.[0]).toMatchObject({
    orderId,
    split: true,
    ready: false,
    pageNum: 1,
    extensionFilter: '{"sample":["IP"]}',
    dateStart: '2026-01-01',
    headerSort: { field: 'size', asc: false },
  });
  expect(api.exportExcel.mock.lastCall?.[0].keyword).toBeUndefined();
  await click(root, '重置');
  expect(api.page.mock.lastCall?.[0]).toMatchObject({
    orderId,
    split: true,
    pageNum: 1,
    extensionFilter: undefined,
    headerSort: undefined,
    dateStart: undefined,
  });
});
it('失去来源权后不再展示旧行，迟到结果不能写回', async () => {
  const { root, find } = await mount();
  let resolve!: (value: unknown) => void;
  api.page.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    })
  );
  find('a-form').props.onFinish();
  denied.add('order:productionorder:query');
  user.permissionVersion++;
  await settle();
  resolve({ data: { list: [order], total: 1 } });
  await settle();
  expect(content(root)).not.toContain('MO-0001');
  expect(find('table')).toBeUndefined();
});
it('无分码权时保留独立授权的工厂汇总', async () => {
  denied.add('orderTrack.lines');
  const { root } = await mount();
  expect(content(root)).not.toContain('分色分码');
  expect(content(root)).toContain('加工厂汇总');
});
it('无导出、齐料列、工厂和分码权时隐藏表头、操作和筛选入口', async () => {
  ['order:track:export', 'orderTrack.materials', 'orderTrack.lines', 'partner:factory:query'].forEach((key) => denied.add(key));
  const { root, find } = await mount();
  expect(content(root)).not.toContain('导出');
  expect(find('a-radio-group')).toBeUndefined();
  expect(find('table').props.columns.map((column: { dataIndex: string }) => column.dataIndex)).not.toContain('ready');
  expect(content(root)).not.toContain('未齐料');
});

it.each(['0', '001', '', '9223372036854775808', '184467440737095516170', null, [orderId, orderId]].map((raw) => ({ raw })))(
  '非法来源 $raw 不可退回全部订单，须明确解除来源',
  async ({ raw }) => {
    route.query = { orderId: raw };
    const { root } = await mount();
    expect(api.page).not.toHaveBeenCalled();
    expect(content(root)).not.toContain(order.orderNo!);
    await click(root, '全部订单');
    expect(api.replace).toHaveBeenCalledWith({ path: trackPath });
    route.query = {};
    await settle();
    expect(api.page.mock.lastCall?.[0].orderId).toBeUndefined();
    expect(content(root)).toContain(order.orderNo!);
  }
);

it('限定原单后拒绝夹带其他订单，错误来源不能打开详情或触发导出', async () => {
  route.query = { orderId: '2' };
  const { find, root } = await mount();
  expect(api.page.mock.lastCall?.[0].orderId).toBe('2');
  expect(content(root)).not.toContain(order.orderNo!);
  expect(find('a')).toBeUndefined();
  route.query = { orderId };
  await settle();
  const old = find('a');
  route.query = { orderId: 'bad' };
  await settle();
  await old.props.onClick({ stopPropagation: vi.fn() });
  expect(api.detail).not.toHaveBeenCalled();
  expect(api.exportExcel).not.toHaveBeenCalled();
  expect(api.page.mock.lastCall?.[0].orderId).toBe(orderId);
});

it('已打开来源的款类收窄、撤空及恢复时清除原详情并重新按原单取数', async () => {
  route.query = { orderId };
  const { root, find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(content(root)).toContain('工序进度');
  api.page.mockResolvedValueOnce({ data: { total: 0, list: [] } });
  denied.add('product:item:queryFormalItem');
  await settle();
  expect(find('panel').props.open).toBe(false);
  expect(content(root)).not.toContain(order.orderNo!);
  expect(api.page.mock.lastCall?.[0].orderId).toBe(orderId);
  const count = api.page.mock.calls.length;
  denied.add('product:item:queryDesignItem');
  await settle();
  expect(api.page).toHaveBeenCalledTimes(count);
  expect(access(user).canExport()).toBe(false);
  denied.clear();
  await settle();
  expect(api.page.mock.lastCall?.[0].orderId).toBe(orderId);
  expect(content(root)).toContain(order.orderNo!);
});

it('制单、报工、外协与成品入库分别核对来源字段，缺少来源时不生成衍生筛选和排序', () => {
  const { view } = access(user);
  for (const key of ['issuedQty', 'reportedQty', 'outsourcedQty', 'stockInQty', 'pendingQty', 'completed']) expect(view(key)).toBe(true);
  denied.add('mpsOrder.productionLineId');
  expect(view('issuedQty')).toBe(false);
  expect(view('reportedQty')).toBe(true);
  denied.add('supplyProgress.rejected');
  expect(view('reportedQty')).toBe(false);
  expect(view('stockInQty')).toBe(false);
  expect(view('outsourcedQty')).toBe(true);
  denied.clear();
  denied.add('stockSelfin.lines');
  expect(view('stockInQty')).toBe(false);
  expect(view('completionRate')).toBe(false);
  expect(view('outsourcedQty')).toBe(true);
  denied.clear();
  denied.add('cooperationProcessreturn.sourceLineId');
  expect(view('outsourcedQty')).toBe(false);
  expect(view('stockInQty')).toBe(false);
  const query = queryFor({ pageSize: 20, pageNum: 1, completed: true, headerSort: { field: 'pendingQty', asc: true } }, view);
  expect(query.completed).toBeUndefined();
  expect(query.headerSort).toBeUndefined();
});

it('反查任务拒绝其他生产单的返回以及过期行点击', async () => {
  const { find, root } = await mount();
  tasks.mockResolvedValueOnce({ data: { total: 1, list: [{ id: '91', number: 'DEMO-OTHER', productionId: '10' }] } })
    .mockResolvedValueOnce({ data: { total: 1, list: [{ id: '92', number: 'DEMO-THIS', productionId: orderId }] } });
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('tasks');
  await settle();
  expect(content(root)).not.toContain('DEMO-OTHER');
  find('a-tabs').props['onUpdate:activeKey']('lines');
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('tasks');
  await settle();
  const link = all(root).find((item) => item.type === 'a' && content(item) === 'DEMO-THIS')!;
  expect(link).toBeDefined();
  denied.add('orderTask.productionId');
  await settle();
  await link.props.onClick({ stopPropagation: vi.fn() });
  expect(api.push).not.toHaveBeenCalled();
  expect(content(root)).not.toContain('DEMO-THIS');
});

/** 相同款号、颜色、尺码保留两个原始生产行，分批入库各有独立行键。 */
function receiptDetail(): TrackRow {
  const complete = { canOperate: true, itemCode: 'SAMPLE-01', reportedQty: '8', stockInQty: '8', outsourcedQty: '0' };
  const receipt = {
    id: '9223372036854775791', productionLineId: first.id, date: '2026-12-31', number: 'SELF-01',
    sequence: 1, progressNumber: 'PROGRESS-01', mpsNumber: 'MPS-01', mpsSeq: 2, quantity: '0.10000001',
  };
  return {
    ...order,
    lines: [{ ...first, ...complete }, { ...second, ...complete }],
    selfReceipts: [
      receipt,
      { ...receipt, number: 'SELF-02', id: '9223372036854775792', quantity: '0.2' },
      { ...receipt, productionLineId: second.id, id: '9223372036854775793', sequence: 2, quantity: '1', mpsNumber: null, mpsSeq: null },
    ],
  };
}

type Entry = NonNullable<TrackRow['selfReceipts']>[number] & { po?: string; position: number };
type ReceiptState = {
  rows: Entry[];
  columns: { dataIndex: string }[];
  onlyLine: boolean;
  subtotal?: string;
  busy: boolean;
  failed: boolean;
  load: () => Promise<void>;
  summarize: (rows: Entry[]) => void;
  paginate: (page: number, size: number) => void;
};

/** 单独挂载原组件，复用其授权监听和异步加载，避免列表渲染占用不同的详情回执。 */
async function receiptState() {
  const app = renderer.createApp({ ...SelfReceipts, render: () => null }, { orderId, lineId: first.id, milestoneName: '裁剪' });
  app.provide(ssrContextKey, { modules: new Set() });
  const state = Reflect.get(app.mount(node('root')).$, 'setupState') as ReceiptState;
  cleanups.push(() => app.unmount());
  await settle();
  return state;
}

it('自制整件按原配码键区分同款分批与旧直接报工，表头筛选后合计不随翻页变化', async () => {
  api.detail.mockResolvedValue({ data: receiptDetail() });
  const state = await receiptState();
  expect(api.detail).toHaveBeenCalledWith(orderId, '裁剪', true);
  expect(state.rows.map((row) => row.id)).toEqual(['9223372036854775791', '9223372036854775792']);
  state.summarize(state.rows);
  expect(state.subtotal).toBe('0.30000001');
  state.paginate(2, 1);
  expect(state.subtotal).toBe('0.30000001');
  state.onlyLine = false;
  expect(state.rows[2]).toMatchObject({ position: 2, po: '淘宝', productionLineId: second.id });
  expect(state.rows[2].mpsNumber).toBeUndefined();
  state.summarize(state.rows.slice(1));
  expect(state.subtotal).toBe('1.2');
  denied.add('productionOrderLine.po');
  expect(state.rows).toEqual([]);
  await settle();
  expect(state.rows[0].po).toBeUndefined();
  expect(state.columns.some((item) => item.dataIndex === 'po')).toBe(false);
});

it('整件核对拒绝缺来源、错单行、数量缺失、重复入库行及不完整制单，完整空数组可以正常展示', async () => {
  const source = receiptDetail();
  const entry = source.selfReceipts![0];
  api.detail.mockResolvedValue({ data: { ...source, selfReceipts: [] } });
  const state = await receiptState();
  expect(state.failed).toBe(false);
  expect(state.rows).toHaveLength(0);
  for (const invalid of [
    { selfReceipts: undefined }, { id: first.id }, { lines: source.lines!.slice(1) },
    { lines: [{ ...source.lines![0], outsourcedQty: undefined }] },
    { lines: [{ ...source.lines![0], canOperate: false }] },
    { selfReceipts: [entry, entry] },
    ...[{ id: 1 }, { productionLineId: order.id }, { quantity: '0' }, { quantity: null }, { sequence: 0 }, { mpsSeq: null },
      { progressNumber: ' ' }].map((patch) => ({ selfReceipts: [{ ...entry, ...patch }] })),
  ]) {
    api.detail.mockResolvedValueOnce({ data: { ...source, ...invalid } });
    await state.load();
    expect(state.failed).toBe(true);
    expect(state.rows).toHaveLength(0);
    expect(state.subtotal).toBeUndefined();
  }
});

it('整件核对在报工、外协、原单或仓库失权时同步清空，撤权前的晚回包不得恢复单号', async () => {
  api.detail.mockResolvedValue({ data: receiptDetail() });
  const state = await receiptState();
  for (const code of ['stockSelfin.date', 'stockSelfin.number', 'stockSelfin.styleId', 'supplyProgress.number',
    'basicWarehouse.code', 'cooperationProcessreturn.sourceLineId', 'orderTrack.outsourcedQty', 'productionOrder.lines']) {
    expect(state.rows.length).toBe(2);
    denied.add(code);
    expect(state.rows).toEqual([]);
    expect(state.columns).toEqual([]);
    await settle();
    denied.delete(code);
    await settle();
  }
  let resolve!: () => void;
  api.detail.mockImplementationOnce(() => new Promise((done) => { resolve = () => done({ data: receiptDetail() }); }));
  const late = state.load();
  denied.add('stock:selfin:query');
  resolve();
  await late;
  expect(state.rows).toEqual([]);
  expect(state.busy).toBe(false);
  denied.add('mps:order:query');
  denied.delete('stock:selfin:query');
  await settle();
  expect(state.failed).toBe(true);
  const source = receiptDetail();
  api.detail.mockResolvedValueOnce({ data: { ...source, selfReceipts: source.selfReceipts!.slice(2) } });
  await state.load();
  state.onlyLine = false;
  expect(state.failed).toBe(false);
  expect(state.rows[0].position).toBe(2);
  expect(state.columns.some((item) => item.dataIndex === 'mpsNumber')).toBe(false);
});
