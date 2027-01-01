import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { TableOperator } from '/@/test-utils/reference-layout';
import { defineComponent, h, ssrContextKey, reactive } from 'vue';
import * as runtime from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { ProgressRow } from '/@/api/business/progress/progress-model';
import BatchGrid from '/@/components/business/report-note/batch-grid.vue';
import List from '../list.vue';
import Detail from '../form.vue';

const api = vi.hoisted(() => ({
  page: vi.fn(),
  detail: vi.fn(),
  history: vi.fn(),
  review: vi.fn(),
  unreview: vi.fn(),
  remark: vi.fn(),
  closeLine: vi.fn(),
  reply: vi.fn(),
  exportExcel: vi.fn(),
  push: vi.fn(),
  resetChanges: vi.fn(),
  restore: vi.fn(),
  saveNote: vi.fn(),
  references: vi.fn(),
  resources: new Set<string>(),
  denied: new Set<string>(),
}));
vi.mock('/@/api/business/progress/progress-api', () => ({ progressApi: api }));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: defineComponent({
  setup: (_, { attrs }) => () => h('report-note', attrs),
}) }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.references }));
vi.mock('/@/api/business/order/order-api', () => ({ statusNames: { APPROVED: '已审核' } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: (error: { code?: number }) => error,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn(), warning: vi.fn() },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  ArrowLeftOutlined: () => null,
  ReloadOutlined: () => null,
  SearchOutlined: () => null,
  DownloadOutlined: () => null,
}));
vi.mock('/@/components/business/design/source-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: api.resources,
    hasPermission: (code: string) => !api.denied.has(code),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has('write:' + resource + '.' + key),
  }),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn(), push: api.push }), useRoute: () => route }));
const route = reactive({ path: '/business/progress/list', query: {} as { orderId?: string; reminded?: string | string[] } });
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({
        resetChanges: api.resetChanges,
        captureScroll: () => api.restore,
        requestClose: () => {
          if (attrs.open) (attrs.onClose as () => void)();
          return true;
        },
      });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: () => attrs.onClose })] : []);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () => {
        const rows = (attrs.dataSource || attrs['data-source']) as Record<string, unknown>[];
        const columns = attrs.columns as { dataIndex: string; companyDisplay?: (row: object) => string }[];
        return h(
          'table',
          attrs,
          [slots.action?.(), ...rows.flatMap((record) => columns.map((column) =>
            column.companyDisplay?.(record) ?? slots.bodyCell?.({ record, column, text: record[column.dataIndex] })
          ))]
        );
      },
  }),
}));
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
client(BatchGrid, '../../../../components/business/report-note/batch-grid.vue');
const first: ProgressRow = {
  id: '9007199254741901',
  orderNo: 'FP-001',
  remark1: '待确认',
  itemName: '纯棉面料',
  quantity: '50.000000',
  netQty: '49.99999989',
  pendingQty: '0.00000011',
  canOperate: true,
  reviewed: false,
  version: 3,
  revision: 0,
};
const second = { ...first, id: '9007199254741902', orderNo: 'FP-002' };
const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.resetAllMocks();
  api.denied.clear();
  api.resources.clear();
  api.references.mockImplementation(async (path: string, params: { ids?: string; view: string }) => ({
    data: {
      columns: [{ code: 'ext_1', label: '批注' }],
      rows: (params.ids?.split(',') ?? []).map((id) => ({ id, values: { ext_1: [path.split('/')[3], params.view, id].join('/') } })),
    },
  }));
  route.query = {};
  api.page.mockResolvedValue({ data: { total: 2, list: [first, second] } });
  api.detail.mockResolvedValue({ data: { ...first, traces: [{ id: '20', kind: 'Receipt', number: 'RC-01', quantity: '50.000000' }] } });
  api.history.mockResolvedValue({ data: [{ revision: 1, action: 'REVIEW', operatorName: '张三' }] });
});
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});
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
    'input-number',
    'modal',
    'alert',
    'empty',
    'select',
    'select-option',
    'checkbox',
    'range-picker',
    'card',
    'tabs',
    'tab-pane',
    'textarea',
    'typography-text',
    'pagination',
  ])
    app.component('a-' + name, container('a-' + name));
  const root = node('root');
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type)!;
  const select = async (rows: ProgressRow[]) => {
    find('table').props.rowSelection.onChange(rows.map((r) => r.id));
    await settle();
  };
  return { root, find, select };
}

it('催复入口复用服务器可见时间，默认新到旧，重置及导出保持范围，切回普通页后解除', async () => {
  route.query = { reminded: '1' };
  api.denied.add('order:purchaseprogress:remind');
  const { root } = await mount();
  const expected = expect.objectContaining({ reminded: true, headerSort: { field: 'replyRemindedAt', asc: false } });
  expect(api.page).toHaveBeenLastCalledWith(expected);
  expect(content(root)).toContain('仅显示当前有权查看且仍有催复时间的采购行');
  await click(root, '重置');
  await settle();
  expect(api.page).toHaveBeenLastCalledWith(expected);
  await click(root, '导出');
  await settle();
  expect(api.exportExcel).toHaveBeenLastCalledWith(expected);
  route.query = {};
  await settle();
  expect(api.page.mock.lastCall?.[0].reminded).toBeUndefined();
  expect(api.page.mock.lastCall?.[0].headerSort).toBeUndefined();
});
it.each([
  [{ reminded: '1' }, 'purchaseProgress.replyRemindedAt'],
  [{ reminded: '1' }, 'order:purchaseprogress:query'],
  [{ reminded: '1', orderId: '9' }, ''],
  [{ reminded: '0' }, ''],
  [{ reminded: ['1', '1'] }, ''],
] as [typeof route.query, string][])('催复入口条件不合法或失权时不退回全部采购 %o %s', async (query, denied) => {
  route.query = query;
  if (denied) api.denied.add(denied);
  const { find } = await mount();
  expect(api.page).not.toHaveBeenCalled();
  expect(find('a-alert').props.message).toContain('催复入口无效');
  expect(api.exportExcel).not.toHaveBeenCalled();
});
it('催复查看中突然混入空单号也不能延用旧列表，清理错误入口后才重新查询', async () => {
  route.query = { reminded: '1' };
  const { find } = await mount();
  const before = api.page.mock.calls.length;
  route.query = { reminded: '1', orderId: '' };
  await settle();
  expect(find('a-alert').props.message).toContain('催复入口无效');
  expect(api.page.mock.calls).toHaveLength(before);
  route.query = {};
  await settle();
  expect(api.page.mock.lastCall?.[0].reminded).toBeUndefined();
});
it('切换采购单与催复入口时不沿用前一个范围', async () => {
  route.query = { orderId: first.id };
  await mount();
  expect(api.page.mock.lastCall?.[0].orderId).toBe(first.id);
  route.query = { reminded: '1' };
  await settle();
  expect(api.page.mock.lastCall?.[0].orderId).toBeUndefined();
  expect(api.page.mock.lastCall?.[0].reminded).toBe(true);
  route.query = { orderId: second.id };
  await settle();
  expect(api.page.mock.lastCall?.[0].orderId).toBe(second.id);
  expect(api.page.mock.lastCall?.[0].reminded).toBeUndefined();
});
it('混合采购列表及批量备注分别按真实采购单主键只读展示，不按采购行号或同名编码合并', async () => {
  api.resources.add('fabricPurchase').add('accessoryPurchase');
  const rows = [
    { ...first, orderId: '9007199254741981', accessoryFlag: false, orderNo: '旧单' },
    { ...second, orderId: '9007199254741982', accessoryFlag: true, orderNo: '旧单' },
    { ...second, id: '9007199254741903', accessoryFlag: false, orderNo: '旧单' },
  ];
  api.page.mockResolvedValue({ data: { total: rows.length, list: rows } });
  const { root, find, select } = await mount();
  await settle();
  expect(api.references).toHaveBeenCalledWith('/admin/pageFields/fabricPurchase/references', { view: 'list', ids: rows[0].orderId });
  expect(api.references).toHaveBeenCalledWith('/admin/pageFields/accessoryPurchase/references', { view: 'list', ids: rows[1].orderId });
  expect(content(root)).toContain('fabricPurchase/list/9007199254741981');
  expect(content(root)).toContain('accessoryPurchase/list/9007199254741982');
  const columns = find('table').props.columns.filter((column: { reference?: boolean }) => column.reference);
  expect(columns).toHaveLength(2);
  expect(columns[0].companyDisplay(rows[1])).toBe('—');
  expect(columns[1].companyDisplay(rows[0])).toBe('—');
  expect(columns[0].companyDisplay(rows[2])).toBe('—');
  await select(rows.slice(0, 2));
  await click(root, '跟进备注');
  await settle();
  expect(content(find('panel'))).toContain('fabricPurchase/detail/9007199254741981');
  expect(content(find('panel'))).toContain('accessoryPurchase/detail/9007199254741982');
  expect(find('panel').props.dirty).toBe(false);
  expect(JSON.stringify(find('panel').props.draft)).not.toContain('ext_1');
});
it('单类别采购沿用原来可筛选的来源扩展，不重复读取采购动态字段', async () => {
  api.resources.add('fabricPurchase');
  const { find } = await mount();
  const row = { ...first, orderId: '902', accessoryFlag: false, extensions: { ext_1: ['原有字段'] } };
  api.page.mockResolvedValueOnce({ data: { total: 1, list: [row] } });
  api.detail.mockResolvedValueOnce({ data: row });
  const group = find('a-radio-group');
  group.props['onUpdate:value'](false);
  group.props.onChange();
  await settle();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  await settle();
  expect(api.detail).toHaveBeenCalledWith(row.id);
  expect(api.references).not.toHaveBeenCalled();
});
it('面辅料共用编码、供应商或主键时，列表和批量备注只展示本行可见的档案、生产和申购来源', async () => {
  const ids = {
    partnerSupplier: '9007199254743819', materialItem: '781', materialAccessory: '781',
    productionOrder: '902', fabricRequisition: '581', accessoryRequisition: '581',
  };
  for (const source of Object.keys(ids)) api.resources.add(source);
  const fabric = {
    ...first, accessoryFlag: false, supplierId: ids.partnerSupplier, supplierName: '同名供应商',
    materialId: ids.materialItem, itemCode: '同号', productionId: ids.productionOrder, productionNo: 'SC-01',
    requisitionId: ids.fabricRequisition, requisitionNo: 'SG-01',
  };
  const accessory = { ...fabric, id: second.id, accessoryFlag: true, productionId: undefined, shares: 'SC-01、SC-02' };
  api.page.mockResolvedValueOnce({ data: { total: 2, list: [fabric, accessory] } });
  const { root, find, select } = await mount();
  await settle();
  await settle();
  expect(api.references).toHaveBeenCalledTimes(6);
  for (const [source, id] of Object.entries(ids)) {
    expect(api.references).toHaveBeenCalledWith('/admin/pageFields/' + source + '/references', { view: 'list', ids: id });
    expect(content(find('table'))).toContain(source + '/list/' + id);
  }
  const field = (source: string) => find('table').props.columns.find((c: { dataIndex: string }) => c.dataIndex.includes('.' + source + '.'));
  expect(field('materialItem').companyDisplay(accessory)).toBe('—');
  expect(field('accessoryRequisition').companyDisplay(fabric)).toBe('—');
  expect(field('productionOrder').companyDisplay(accessory)).toBe('—');
  expect(content(find('table'))).toContain('SC-01、SC-02');
  await select([fabric, accessory]);
  await click(root, '跟进备注');
  await settle();
  await settle();
  for (const [source, id] of Object.entries(ids)) expect(content(find('panel'))).toContain(source + '/detail/' + id);
  expect(find('panel').props.dirty).toBe(false);
  expect(JSON.stringify(find('panel').props.draft)).not.toContain('ext_1');
});
it('单类采购详情保留原物料名称，按可见名称关联物料，不能仅凭同号或分摊文本读取生产和申购单', async () => {
  api.resources.add('fabricPurchase').add('materialItem').add('productionOrder').add('fabricRequisition');
  api.denied.add('purchaseProgress.itemCode');
  const row = {
    ...first, orderId: '101', accessoryFlag: false, materialId: '301', itemName: '历史面料名',
    productionNo: 'SC-01', shares: 'SC-01、SC-02', requisitionNo: 'SG-01',
  };
  const { find } = await mount();
  api.page.mockResolvedValueOnce({ data: { total: 1, list: [row] } });
  api.detail.mockResolvedValueOnce({ data: row });
  const group = find('a-radio-group');
  group.props['onUpdate:value'](false);
  group.props.onChange();
  await settle();
  await settle();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  await settle();
  expect(api.references).toHaveBeenCalledTimes(2);
  expect(content(find('panel'))).toContain('历史面料名');
  expect(content(find('panel'))).toContain('materialItem/detail/301');
});
it.each([
  'purchaseProgress.accessoryFlag', 'purchaseProgress.supplierName', 'fabricPurchase.partyId', 'partnerSupplier.name',
  'partner:supplier:query',
])('缺少 %s 时不能借另一类采购权限读取面料供应商资料', async (denied) => {
  api.denied.add(denied);
  api.resources.add('partnerSupplier');
  const row = { ...first, accessoryFlag: false, supplierId: '901', supplierName: '供应商' };
  api.page.mockResolvedValueOnce({ data: { total: 1, list: [row] } });
  api.detail.mockResolvedValueOnce({ data: row });
  const { find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  await settle();
  expect(api.references).not.toHaveBeenCalled();
});
it('采购行隐藏物料标识、生产单号和申购来源后，即使响应仍有键也不读取对应扩展', async () => {
  api.resources.add('materialItem').add('productionOrder').add('fabricRequisition');
  api.denied.add('fabricPurchaseLine.itemCode').add('fabricPurchaseLine.itemName')
    .add('fabricPurchaseLine.productionNo').add('fabricPurchaseLine.requisitionLineId');
  const row = {
    ...first, accessoryFlag: false, itemCode: 'ML', materialId: '701',
    productionNo: 'SC', productionId: '702', requisitionNo: 'SG', requisitionId: '703',
  };
  api.page.mockResolvedValueOnce({ data: { total: 1, list: [row] } });
  await mount();
  await settle();
  expect(api.references).not.toHaveBeenCalled();
});
it('追溯页按原始单据类型和真实主键取值，未切入及换到历史后不展示', async () => {
  api.resources.add('supplyReceipt').add('supplyInbound').add('fabricPurchase');
  api.detail.mockResolvedValue({ data: {
    ...first, orderId: '902', accessoryFlag: false,
    traces: [{ id: '20', kind: 'Receipt', number: '同号' }, { id: '21', kind: 'Inbound', number: '同号' }],
  } });
  const { find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  await settle();
  expect(api.references).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/fabricPurchase/references', { view: 'detail', ids: '902' });
  expect(content(find('panel'))).toContain('fabricPurchase/detail/902');
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  await settle();
  expect(api.references).toHaveBeenCalledWith('/admin/pageFields/supplyReceipt/references', { view: 'detail', ids: '20' });
  expect(api.references).toHaveBeenCalledWith('/admin/pageFields/supplyInbound/references', { view: 'detail', ids: '21' });
  expect(content(find('panel'))).toContain('supplyReceipt/detail/20');
  expect(content(find('panel'))).toContain('supplyInbound/detail/21');
  find('a-tabs').props['onUpdate:activeKey']('history');
  await settle();
  expect(content(find('panel'))).not.toContain('/detail/');
});
it.each(['purchaseTrace.kind', 'purchaseTrace.number', 'supply:receipt:query', 'supplyReceipt.number'])('缺少 %s 时不读取收货单动态字段', async (denied) => {
  api.denied.add(denied);
  api.resources.add('supplyReceipt');
  const { find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  expect(api.references).not.toHaveBeenCalled();
});
it('两条采购行可共用结案说明，提交前保留双版本和字符串主键', async () => {
  const { root, find, select } = await mount();
  await select([first, second]);
  await click(root, '采购行结案');
  await settle();
  find('a-textarea').props['onUpdate:value'](' 供应商无法再供 ');
  await find('a-modal').props.onOk();
  expect(api.closeLine).toHaveBeenCalledWith([first, second].map(({ id }) => ({ id, version: 3, revision: 0, lineCloseReason: '供应商无法再供' })));
});
it('登记回复超时默认两天，未填扣分不传空字符串', async () => {
  const { root, find, select } = await mount();
  api.detail.mockResolvedValue({ data: { ...first, revision: 1, replyOverDays: 2, replyRegisteredAt: '2026-12-30' } });
  await select([first]);
  await click(root, '登记回复超时');
  await settle();
  await find('a-modal').props.onOk();
  await settle();
  expect(api.reply).toHaveBeenCalledWith([{ id: first.id, version: 3, revision: 0, replyOverDays: 2 }]);
  expect(find('a-modal').props.open).toBeDefined();
  expect(find('a-modal').props['ok-text']).toBe('关闭');
  expect(all(find('a-modal')).find((el) => el.type === 'a-form')!.props.disabled).toBe(true);
  await find('a-modal').props.onOk();
  await settle();
  expect(api.reply).toHaveBeenCalledTimes(1);
  expect(find('a-modal')).toBeUndefined();
});

it('回读修订号变大但登记已被撤销时不能显示成功或重复提交', async () => {
  const { root, find, select } = await mount();
  api.detail.mockResolvedValue({ data: { ...first, revision: 2 } });
  await select([first]);
  await click(root, '登记回复超时');
  await settle();
  await find('a-modal').props.onOk();
  await settle();
  expect(find('a-alert').props.type).toBe('warning');
  expect(find('a-alert').props.message).toContain('勿重复提交');
  await find('a-modal').props.onOk();
  expect(api.reply).toHaveBeenCalledTimes(1);
});
it('当前采购类别没有仓库查看权时，仍能复核但不能登记超时或行结案', async () => {
  api.denied.add('fabricPurchase.warehouse');
  api.denied.add('accessoryPurchase.warehouse');
  const { root } = await mount();
  expect(content(root)).toContain('复核');
  expect(content(root)).not.toContain('登记回复超时');
  expect(content(root)).not.toContain('采购行结案');
  expect(content(root)).not.toContain('站内催复');
});

it('点击单号进入详情，保留小数和追溯，切换页签才加载历史', async () => {
  const { root, find } = await mount();
  expect(content(root)).toContain('0.00000011');
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(api.detail).toHaveBeenCalledWith(first.id);
  expect(api.history).not.toHaveBeenCalled();
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  expect(content(find('panel'))).toContain('RC-01');
  find('a-tabs').props['onUpdate:activeKey']('history');
  await settle();
  expect(api.history).toHaveBeenCalledWith(first.id);
  expect(content(find('panel'))).toContain('张三');
});
it('批量跟进整表同时显示，交错填写保留原始行，只发送有改动的字段及双版本', async () => {
  const { root, find, select } = await mount();
  await select([first, second]);
  await click(root, '跟进备注');
  expect(api.detail).not.toHaveBeenCalled();
  const editors = () => all(find('panel')).filter((el) => el.type === 'a-textarea').map((el) => el.props);
  expect(editors()).toHaveLength(10);
  expect(content(find('panel'))).toContain('FP-001');
  expect(content(find('panel'))).toContain('FP-002');
  expect(content(find('panel'))).toContain('欠交 0.00000011');
  expect(content(find('panel'))).not.toMatch(/上一条|下一条/);
  expect(editors()[0].maxlength).toBe(500);
  expect(editors()[0]['aria-label']).toContain('未交原因');
  editors()[0]['onUpdate:value']('延期');
  editors()[5]['onUpdate:value']('');
  editors()[1]['onUpdate:value']('追货\n跟单');
  await settle();
  expect(first.remark1).toBe('待确认');
  expect(second.remark1).toBe('待确认');
  expect(editors()[0].value).toBe('延期');
  expect(content(find('panel'))).toContain('已修改 2 条');
  const grid = all(find('panel')).find((el) => el.type === 'table')!;
  grid.props.onLocalRows([second]);
  await settle();
  expect(content(find('panel'))).toContain('含筛选隐藏的 1 条');
  const savedFirst = { ...first, version: 4, revision: 7, remark1: '延期', remark2: '追货\n跟单' };
  const savedSecond = { ...second, revision: 2, remark1: '' };
  api.page.mockResolvedValueOnce({ data: { total: 2, list: [savedSecond, savedFirst] } });
  await click(root, '保存备注');
  expect(api.remark).toHaveBeenCalledWith([
    { id: first.id, version: 3, revision: 0, remark1: '延期', remark2: '追货\n跟单' },
    { id: second.id, version: 3, revision: 0, remark1: '' },
  ]);
  expect(api.page).toHaveBeenCalledTimes(2);
  expect(find('panel').props.open).toBe(true);
  expect(find('panel').props.dirty).toBe(false);
  expect(find('table').props.rowSelection.selectedRowKeys).toEqual([first.id, second.id]);
  expect(editors()[0].value).toBe('延期');
  expect(editors()[5].value).toBe('');
  expect(api.resetChanges).toHaveBeenCalledTimes(1);
  expect(api.restore).toHaveBeenCalledTimes(1);
  editors()[0]['onUpdate:value']('已催办');
  await settle();
  api.page.mockResolvedValueOnce({ data: { total: 2, list: [{ ...savedFirst, revision: 9, remark1: '已催办' }, savedSecond] } });
  await click(root, '保存备注');
  expect(api.remark).toHaveBeenLastCalledWith([{ id: first.id, version: 4, revision: 7, remark1: '已催办' }]);
  expect(api.detail).not.toHaveBeenCalled();
  expect(find('panel').props.dirty).toBe(false);
});
it('批量跟进的空备注与恢复原值不算修改，保存时跳过未改的采购行', async () => {
  const { root, find, select } = await mount();
  await select([first, second]);
  await click(root, '跟进备注');
  const editors = all(find('panel')).filter((el) => el.type === 'a-textarea');
  const save = all(find('panel')).find((el) => el.type === 'a-button' && content(el).trim() === '保存备注')!;
  expect(save.props.disabled).toBe(true);
  editors[1].props['onUpdate:value']('');
  editors[0].props['onUpdate:value']('更新');
  await settle();
  expect(save.props.disabled).toBe(false);
  editors[0].props['onUpdate:value'](first.remark1);
  await settle();
  expect(save.props.disabled).toBe(true);
  await save.props.onClick();
  expect(api.remark).not.toHaveBeenCalled();
  editors[9].props['onUpdate:value']('末行补充');
  await settle();
  api.page.mockResolvedValueOnce({ data: { total: 1, list: [first] } });
  api.detail.mockResolvedValueOnce({ data: { ...second, revision: 1, remark5: '末行补充' } });
  await click(root, '保存备注');
  expect(api.remark).toHaveBeenCalledWith([{ id: second.id, version: 3, revision: 0, remark5: '末行补充' }]);
  expect(api.detail).toHaveBeenCalledExactlyOnceWith(second.id);
  expect(find('panel').props.open).toBe(true);
  expect(find('panel').props.dirty).toBe(false);
  expect(content(find('panel'))).toContain('FP-002');
  expect(find('table').props.rowSelection.selectedRowKeys).toEqual([first.id]);
});
it('在进度记录页保存单行备注后不跳页，回读新修订号及只读状态', async () => {
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '跟进备注');
  find('a-textarea').props['onUpdate:value']('新备注');
  find('a-tabs').props['onUpdate:activeKey']('history');
  await settle();
  api.detail.mockResolvedValueOnce({ data: { ...first, revision: 4, remark1: '新备注', canOperate: false } });
  await click(root, '保存备注');
  expect(find('panel').props.open).toBe(true);
  expect(find('a-tabs').props['active-key']).toBe('history');
  expect(api.history).toHaveBeenCalledTimes(2);
  expect(content(find('panel'))).toContain('只读');
  expect(content(find('panel'))).not.toContain('保存备注');
  expect(find('panel').props.dirty).toBe(false);
});
it('写入业务失败保留草稿，成功后若回读目标不符则停用旧表单', async () => {
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '跟进备注');
  find('a-textarea').props['onUpdate:value']('保留');
  await settle();
  api.remark.mockRejectedValueOnce({ code: 30001 });
  await click(root, '保存备注');
  expect(find('panel').props.dirty).toBe(true);
  expect(find('a-textarea').props.value).toBe('保留');
  api.detail.mockResolvedValueOnce({ data: { ...second, revision: 1 } });
  expect(await find('panel').props['save-changes']()).toBe(false);
  await settle();
  expect(find('panel').props.open).toBe(true);
  expect(find('a-alert').props.message).toContain('跟进备注已保存');
  expect(find('panel').props['save-changes']).toBeUndefined();
  expect(api.resetChanges).not.toHaveBeenCalled();
  expect(api.remark).toHaveBeenCalledTimes(2);
});
it('独立备注刷新后按采购行主键定位，保留新版本', async () => {
  const row = { ...second, orderId: '300', note: { version: 0, extensions: {} } };
  api.page.mockResolvedValueOnce({ data: { total: 2, list: [first, row] } });
  const { find, select } = await mount();
  await select([row]);
  const note = { version: 0, extensions: { ext_1: ['催货'] } };
  await find('report-note').props.save(note);
  expect(api.saveNote).toHaveBeenCalledWith({ id: second.id, orderId: '300', ...note });
  api.page.mockResolvedValueOnce({ data: { total: 2, list: [{ ...row, note: { ...note, version: 5 } }, first] } });
  await find('report-note').props['refresh-after-save']();
  await settle();
  expect(find('report-note').props.row).toMatchObject({ id: second.id, note: { version: 5 } });
});
it('批量混选按各自来源隐藏受限信息，只读备注保留原文，无查看权的列不渲染', async () => {
  const lines = [{ ...first, accessoryFlag: false, spec: '准看规格' }, { ...second, accessoryFlag: true, spec: '隐藏规格' }];
  api.page.mockResolvedValueOnce({ data: { total: 2, list: lines } });
  api.denied.add('accessoryPurchaseLine.spec');
  api.denied.add('write:purchaseProgress.remark1');
  api.denied.add('purchaseProgress.remark2');
  const { root, find, select } = await mount();
  await select(lines);
  await click(root, '跟进备注');
  const panel = find('panel');
  expect(content(panel)).toContain('准看规格');
  expect(content(panel)).not.toContain('隐藏规格');
  expect(content(panel)).toContain('待确认');
  const editors = all(panel).filter((el) => el.type === 'a-textarea');
  expect(editors).toHaveLength(6);
  expect(editors[0].props['aria-label']).toContain('承诺交期说明');
});
it('勾选复核使用版本和主键，成功后清空选择', async () => {
  const { root, select } = await mount();
  await select([second]);
  await click(root, '复核');
  expect(api.review).toHaveBeenCalledWith([{ id: second.id, version: 3, revision: 0 }]);
  expect(content(root)).toContain('已选 0 条');
});
it('无权备注和历史不显示，不影响其余字段', async () => {
  api.denied.add('purchaseProgress.remark1');
  api.denied.add('order:purchaseprogress:history');
  const { root, find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(content(root)).not.toContain('待确认');
  expect(all(find('panel')).some((el) => el.props.tab === '复核记录')).toBe(false);
  expect(api.history).not.toHaveBeenCalled();
});
it('导出只使用已查询条件；切换到另一个来源或退出来源时不沿用原单', async () => {
  route.query = { orderId: first.id };
  const { root, find } = await mount();
  find('a-input').props['onUpdate:value']('未点击查询');
  await settle();
  await click(root, '导出');
  expect(api.exportExcel.mock.calls[0][0]).toMatchObject({ orderId: first.id });
  expect(api.exportExcel.mock.calls[0][0].keyword).toBeUndefined();
  route.query = { orderId: second.id };
  await settle();
  expect(api.page.mock.lastCall?.[0].orderId).toBe(second.id);
  route.query = {};
  await settle();
  expect(api.page.mock.lastCall?.[0].orderId).toBeUndefined();
});

it('停靠详情中切换来源先关闭详情，再按新单查询', async () => {
  route.query = { orderId: first.id };
  const { find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(find('panel').props.open).toBe(true);
  route.query = { orderId: second.id };
  await settle();
  expect(find('panel').props.open).toBe(false);
  expect(api.page.mock.lastCall?.[0].orderId).toBe(second.id);
});
it('单号穿透用对应单据主键，不用行号或可重复的文本', async () => {
  const orderId = '9007199254741997',
    deliveryId = '9007199254741998';
  api.detail.mockResolvedValue({
    data: { ...first, orderId, accessoryFlag: false, traces: [{ kind: 'FabricDelivery', number: 'DN-1', id: deliveryId }] },
  });
  const { root, find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  await click(root, '查看采购单');
  expect(api.push).toHaveBeenCalledWith({ path: '/business/order/fabric-purchase/list', query: { usageId: orderId } });
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  await click(root, 'DN-1');
  expect(api.push).toHaveBeenLastCalledWith({ path: '/business/supply/fabric-delivery/list', query: { usageId: deliveryId } });
});
it.each(['Receipt', 'Quality', 'Inbound', 'Reject', 'Return', 'Transit'])('从追溯跳转到 %s 原单', async (kind) => {
  api.detail.mockResolvedValue({ data: { ...first, traces: [{ kind, id: second.id, number: 'ST-1' }] } });
  const { root, find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  await click(root, 'ST-1');
  expect(api.push).toHaveBeenCalledWith({ path: '/business/supply/' + kind.toLowerCase() + '/list', query: { usageId: second.id } });
});
it('撤销收货查询权限时不提供跳转', async () => {
  api.denied.add('supply:receipt:query');
  const { find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  expect(all(find('panel')).some((el) => el.type === 'a' && content(el) === 'RC-01')).toBe(false);
});
