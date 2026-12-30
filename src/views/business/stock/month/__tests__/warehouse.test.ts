import { TableOperator } from '/@/test-utils/reference-layout';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import dayjs from 'dayjs';
import { stockMonthApi, type MonthPage } from '/@/api/business/stock/month-api';
import { stockMaterialMonthApi } from '/@/api/business/stock/material-month-api';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import StockMonthList from '/@/views/business/stock/month/list.vue';
import StockMaterialMonthList from '/@/views/business/stock/material-month/list.vue';
import StockDeliveryMonthList from '/@/views/business/stock/delivery-month/list.vue';

const mocks = vi.hoisted(() => ({
  get: vi.fn(), post: vi.fn(), download: vi.fn(), confirm: vi.fn(), destroy: vi.fn(), success: vi.fn(),
  denied: new Set<string>(), dynamic: new Set<string>(), current: true,
}));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.get, postRequest: mocks.post, getDownload: mocks.download }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => mocks.current }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: mocks.dynamic,
    hasPermission: (key: string) => !mocks.denied.has(key),
    canViewField: (resource: string, field: string) => !mocks.denied.has(resource + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: mocks.confirm }, message: { success: mocks.success }, theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  SearchOutlined: () => null, ReloadOutlined: () => null, DownloadOutlined: () => null, UpOutlined: () => null, DownOutlined: () => null,
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('warehouse') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup: (_, ctx) => () => ctx.attrs.open ? h('panel', ctx.attrs, ctx.slots.default?.()) : null,
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: container('report-note') }));

const warehouseId = '9007199254740993701';
const lot = { id: '9007199254740993703', batch: '00041', closing: '0.00000010', opening: '0.0000' };
const month = '2023-12';
const api = '/admin/stock/month';
const response = (props: Partial<MonthPage> = {}) => ({
  data: { warehouseName: '成品一仓', month, list: [lot], total: 42, version: 0, canOperate: true, closed: false, nextMonth: month, ...props },
});
let cleanup: (() => void) | undefined;
async function mount(kind: 'finished' | 'material' = 'finished') {
  const app = renderer.createApp(kind === 'material' ? StockMaterialMonthList : StockMonthList);
  for (const name of ['form', 'form-item', 'row', 'date-picker', 'select', 'input', 'button', 'checkbox', 'alert', 'empty', 'space', 'card', 'tag', 'pagination', 'descriptions', 'descriptions-item'])
    app.component('a-' + name, container(name));
  app.directive('privilege', {});
  app.component('a-popover', defineComponent({
    setup: (_, ctx) => () => h('popover', [ctx.slots.default?.(), ctx.slots.content?.()]),
  }));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const find = (name: string, index = 0) => all(root).filter((n) => n.type === name)[index]?.props;
  const button = (label: string) => all(root).find((n) => n.type === 'button' && content(n).trim() === label)?.props;
  const query = async (period = month, warehouse = warehouseId) => {
    find('date-picker')['onUpdate:value'](period);
    find('warehouse')['onUpdate:value'](warehouse);
    find('warehouse').onChange();
    await settle();
  };
  return { root, find, button, query };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.denied.clear();
  mocks.dynamic.clear();
  mocks.current = true;
  mocks.confirm.mockImplementation(() => ({ destroy: mocks.destroy }));
  mocks.get.mockResolvedValue(response());
  mocks.post.mockResolvedValue({});
});
afterEach(() => cleanup?.());

describe.each(['finished', 'material'] as const)('月结关期 %s', (kind) => {
  const prefix = kind === 'material' ? '/admin/stock/material-month' : api;
  it('按原仓库货位授权区分月报列表与批次预览，原键不随月结动作改变', async () => {
    mocks.dynamic.add('basicWarehouse').add('basicLocation');
    const { query, find, root } = await mount(kind);
    const row = { ...lot, warehouseId, warehouseName: '成品一仓', binId: '81', binName: 'A01' };
    mocks.get.mockImplementation(async (url: string, params: { ids?: string; view?: string }) => url.endsWith('/references')
      ? { data: { columns: [{ code: 'ext_71', label: '库管' }], rows: [{ id: params.ids, values: { ext_71: params.view + '-' + params.ids } }] } }
      : response({ list: [row] }));
    await query();
    const refs = () => find('table').columns.filter((c: { reference?: boolean }) => c.reference);
    await vi.waitFor(() => expect(refs()).toHaveLength(2));
    expect(refs().map((c: { companyDisplay(r: object): string }) => c.companyDisplay(find('table')['data-source'][0])))
      .toEqual(['list-' + warehouseId, 'list-81']);
    expect(mocks.get).toHaveBeenCalledWith('/admin/pageFields/basicLocation/references', { view: 'list', ids: '81' });
    find('table').customRow(find('table')['data-source'][0]).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    await vi.waitFor(() => expect(content(root)).toContain('detail-81'));
    expect(mocks.get).toHaveBeenCalledWith('/admin/pageFields/basicWarehouse/references', { view: 'detail', ids: warehouseId });
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it('原货位字段不可见时忽略返回的货位键并阻止读取扩展', async () => {
    mocks.dynamic.add('basicLocation');
    mocks.denied.add(kind === 'material' ? 'stockMaterialMonth.binName' : 'stockMonth.binName');
    const { query, find } = await mount(kind);
    const row = { ...lot, binId: '81', binName: 'A01' };
    mocks.get.mockResolvedValueOnce(response({ list: [row] }));
    await query();
    expect(find('table')['data-source'][0]).not.toHaveProperty('binId');
    expect(mocks.get.mock.calls.some(([url]) => url.endsWith('/references'))).toBe(false);
  });
  it('期初与期末均可见时才可查询异常，锁月权限撤销后隐藏相关动作', async () => {
    mocks.denied.add(kind === 'finished' ? 'stockMonth.locked' : 'stockMaterialMonth.locked');
    const { query, find, button } = await mount(kind);
    mocks.get.mockResolvedValueOnce(response({ version: 6, closed: true, nextMonth: '2024-01' }));
    await query();
    expect(button('锁月')).toBeUndefined();
    expect(button('重算月结')).toBeUndefined();
    find('checkbox', 1)['onUpdate:checked'](true);
    find('checkbox', 1).onChange();
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith(prefix + '/page', expect.objectContaining({ abnormalOnly: true }));
  });
  it('锁月时不可反结或重算，解锁只发送已确认的版本及月份', async () => {
    const { root, query, button } = await mount(kind);
    mocks.get.mockResolvedValueOnce(response({ version: 5, closed: true, locked: true, nextMonth: '2024-01' }));
    await query();
    expect(button('反月结')?.disabled).toBe(true);
    expect(button('重算月结')?.disabled).toBe(true);
    await click(root, '解锁月份');
    await mocks.confirm.mock.calls[0][0].onOk();
    expect(mocks.post).toHaveBeenCalledWith(prefix + '/unlocks', { warehouseId, month, version: 5 });
  });
  it('跨仓批量月结逐仓复核并使用各自版本', async () => {
    const { root, query, find } = await mount(kind);
    await query();
    const other = '9007199254740993702';
    find('warehouse', 1)['onUpdate:value']([other]);
    await settle();
    mocks.get.mockResolvedValueOnce(response({ version: 5 })).mockResolvedValueOnce(response({ version: 8, warehouseName: '二仓', nextMonth: '2023-11' }));
    await click(root, '批量月结');
    await settle();
    expect(mocks.confirm.mock.calls[0][0].content).toContain('二仓');
    await mocks.confirm.mock.calls[0][0].onOk();
    expect(mocks.post).toHaveBeenCalledWith(prefix + '/batch-closures', { rows: [
      { warehouseId, month, version: 5, catchUp: false }, { warehouseId: other, month, version: 8, catchUp: true },
    ] });
  });
});

async function mountDelivery() {
  const app = renderer.createApp(StockDeliveryMonthList);
  for (const name of ['alert', 'form', 'row', 'form-item', 'card', 'date-picker', 'button', 'space', 'descriptions', 'descriptions-item', 'empty'])
    app.component('a-' + name, container(name));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  return root;
}

it('送货月份首次无有效单时禁止关期，连续关期允许零单月份', async () => {
  const month = dayjs().subtract(1, 'month').format('YYYY-MM');
  const data = { month, version: 1, closed: false, count: 0 };
  mocks.get.mockResolvedValueOnce({ data });
  const root = await mountDelivery();
  const close = () => all(root).find((n) => n.type === 'button' && content(n).trim() === '月结')!.props;
  expect(close().disabled).toBe(true);
  expect(content(root)).toContain('本月无有效送货单');
  close().onClick();
  expect(mocks.confirm).not.toHaveBeenCalled();
  mocks.get.mockResolvedValueOnce({ data: { ...data, latest: dayjs(month + '-01').subtract(1, 'month').format('YYYY-MM') } });
  await all(root).find((item) => item.type === 'form')!.props.onSubmit();
  await settle();
  expect(close().disabled).toBe(false);
  expect(content(root)).toContain('下一结账月 ' + month);
});

it('无单数查看权限不按空月份推断送货状态', async () => {
  mocks.denied.add('stockDeliveryMonth.count');
  const month = dayjs().subtract(1, 'month').format('YYYY-MM');
  mocks.get.mockResolvedValueOnce({ data: { month, version: 1, closed: false, count: 0 } });
  const root = await mountDelivery();
  expect(content(root)).not.toContain('本月无有效送货单');
  await click(root, '月结');
  expect(mocks.confirm).toHaveBeenCalledOnce();
});

it('送货关期独立于库存仓，反结只带月份和版本', async () => {
  const target = dayjs().subtract(1, 'month').format('YYYY-MM');
  mocks.get.mockResolvedValueOnce({ data: { month: target, version: 3, closed: true, latest: target, count: 2 } });
  const root = await mountDelivery();
  expect(mocks.get).toHaveBeenCalledWith('/admin/stock/delivery-month/status', { month: target });
  const row = all(root).find((item) => item.props.class === 'query-form-row');
  expect(row?.children.filter((item) => item.props.class === 'query-form-item')).toHaveLength(2);
  mocks.get.mockResolvedValueOnce({ data: { month: target, version: 4, closed: true, latest: target, count: 2 } });
  await all(root).find((item) => item.type === 'form')!.props.onSubmit();
  await settle();
  expect(mocks.get).toHaveBeenCalledTimes(2);
  await click(root, '反月结');
  await mocks.confirm.mock.calls[0][0].onOk();
  expect(mocks.post).toHaveBeenCalledWith('/admin/stock/delivery-month/reversals', { month: target, version: 4 });
});

describe.each(['finished', 'material'] as const)('月结明细全量表头 %s', (kind) => {
  it('按实际来源在月结列表展示、筛选与导出已发布动态列', async () => {
    const key = kind === 'finished' ? 'productItem_ext_1' : 'materialItem_ext_1';
    const extensionColumns = [{ key, title: '档案 · 等级', numeric: false, searchable: true }];
    mocks.get.mockResolvedValue(response({ extensionColumns, list: [{ ...lot, extensions: { [key]: '甲', batch: '错误批号' } }] }));
    const { root, query, find } = await mount(kind);
    await query();
    const table = find('table');
    expect(table.columns).toContainEqual(expect.objectContaining({ dataIndex: key, headerQuery: true }));
    expect(table['data-source'][0]).toEqual(expect.objectContaining({ [key]: '甲', batch: lot.batch }));
    const headers = { headerFilters: [{ field: key, value: '甲' }], headerSort: { field: key, asc: true } };
    Object.assign(table.query, headers);
    table.onQueryChange();
    await settle();
    await click(root, '导出');
    expect(mocks.download).toHaveBeenCalledWith(expect.stringContaining('/exports'), expect.objectContaining(headers));
  });
  it('数量排序与批号筛选回第一页，翻页导出保持条件，重置清空', async () => {
    const { root, query, find } = await mount(kind);
    const endpoint = kind === 'finished' ? api : '/admin/stock/material-month';
    await query();
    find('pagination').onChange(2, 20);
    await settle();
    const table = find('table');
    expect(table.columns.some((column: { dataIndex: string }) => column.dataIndex === 'closing')).toBe(true);
    expect(table.columns.every((column: { headerQuery: boolean }) => column.headerQuery === true)).toBe(true);
    const headers = { headerFilters: [{ field: 'batch', value: '004' }], headerSort: { field: 'closing', asc: false } };
    Object.assign(table.query, headers);
    table.onQueryChange();
    await settle();
    const first = { warehouseId, month, pageNum: 1, pageSize: 20, ...headers };
    expect(mocks.get).toHaveBeenLastCalledWith(endpoint + '/page', first);
    find('pagination').onChange(2, 20);
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith(endpoint + '/page', { ...first, pageNum: 2 });
    await click(root, '导出');
    expect(mocks.download).toHaveBeenCalledWith(endpoint + '/exports', first);
    await click(root, '重置');
    expect(find('table').query.headerFilters).toBeUndefined();
    expect(find('table').query.headerSort).toBeUndefined();
  });
});

describe('物料月结报表', () => {
  const prefix = '/admin/stock/material-month';
  const fabric = { ...lot, category: '面料', itemCode: 'M01', itemName: '斜纹布', color: '藏青', spec: '150cm', unit: '米' };
  const accessory = { ...lot, id: '9007199254740993704', category: '辅料', itemCode: 'F01', color: '红色', spec: '12mm', unit: '粒' };
  beforeEach(() => {
    mocks.get.mockResolvedValue(response({ warehouseName: '材料一仓', list: [fabric, accessory] }));
  });
  it('仓库候选、批次、翻页与全量导出使用物料端点及同一已查询条件，预览不显示主键', async () => {
    mocks.denied.add('stock:month:query').add('product:item:query').add('stock:finished:query');
    const { root, find, query } = await mount('material');
    expect(find('warehouse').type).toBe('stockMaterialMonthWarehouse');
    expect(find('operator')['table-id']).toBe(TABLE_ID_CONST.BUSINESS.STOCK_MATERIAL_MONTH);
    await stockMaterialMonthApi.warehouses('材料');
    expect(mocks.get).toHaveBeenCalledWith(prefix + '/options/warehouseId', { keyword: '材料' });
    expect(find('select').options.map((item: { value: string }) => item.value)).toEqual(['面料', '辅料']);
    await click(root, '更多筛选');
    find('select')['onUpdate:value']('面料');
    find('input')['onUpdate:value'](' 00041 ');
    find('input', 1)['onUpdate:value']('藏青');
    find('input', 2)['onUpdate:value'](' 150cm ');
    find('checkbox')['onUpdate:checked'](true);
    await query();
    const filters = { warehouseId, month, category: '面料', color: '藏青', spec: '150cm', keyword: '00041', hideZero: true, pageSize: 20 };
    find('pagination').onChange(1, 20);
    await settle();
    find('input')['onUpdate:value']('新值');
    find('pagination').onChange(2, 20);
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith(prefix + '/page', { ...filters, pageNum: 2 });
    await click(root, '导出');
    expect(mocks.download).toHaveBeenCalledWith(prefix + '/exports', { ...filters, pageNum: 1 });
    find('table').customRow(find('table')['data-source'][0]).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    await settle();
    for (const value of ['藏青', '150cm', '斜纹布', '0.0000001']) expect(content(root)).toContain(value);
    expect(content(root)).not.toContain(fabric.id);
    await click(root, '重置');
    expect(find('warehouse').value).toBeUndefined();
    expect(find('select').value).toBeUndefined();
    expect(find('table')['data-source']).toEqual([]);
  });
  it('来源档案逐行裁剪，切换到无权类别时清除不可用的条件', async () => {
    mocks.denied.add('materialAccessory.colors').add('materialAccessory.specifications').add('materialItem.purchaseUnitId');
    const { root, query, find } = await mount('material');
    await query();
    const [cloth, trim] = find('table')['data-source'];
    expect(cloth.color).toBe('藏青');
    expect(cloth.unit).toBeUndefined();
    expect(trim.unit).toBe('粒');
    expect(trim.spec).toBeUndefined();
    expect(trim.color).toBeUndefined();
    await click(root, '更多筛选');
    find('input', 1)['onUpdate:value']('藏青');
    find('input', 2)['onUpdate:value']('150cm');
    Object.assign(find('table').query, {
      headerFilters: [{ field: 'color', value: '藏青' }],
      headerSort: { field: 'spec', asc: false },
    });
    find('select')['onUpdate:value']('辅料');
    find('select').onChange();
    await settle();
    expect(find('input', 1)).toBeUndefined();
    expect(find('table').columns.some((column: { dataIndex: string }) => ['color', 'spec'].includes(column.dataIndex))).toBe(false);
    expect(mocks.get.mock.lastCall?.[1]).toEqual({ warehouseId, month, category: '辅料', pageSize: expect.any(Number), pageNum: 1 });
    find('select')['onUpdate:value'](undefined);
    find('select').onChange();
    await settle();
    expect(find('input', 1).value).toBeUndefined();
  });
  it('补结、反月结按整仓物料提交，不把成品、筛选或页码带入写请求', async () => {
    const { root, query, find } = await mount('material');
    mocks.get.mockResolvedValueOnce(response({ warehouseName: '材料一仓', nextMonth: '2023-10' }));
    find('select')['onUpdate:value']('面料');
    await query();
    await click(root, '补结至所选月');
    const confirm = mocks.confirm.mock.calls[0][0];
    expect(confirm.content).toContain('材料一仓 · 2023-10 至 2023-12');
    expect(confirm.content).toContain('整仓所有面料和辅料');
    mocks.get.mockResolvedValueOnce(response({ closed: true, version: 9, nextMonth: '2024-01' }));
    await Promise.all([confirm.onOk(), confirm.onOk()]);
    await settle();
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenLastCalledWith(prefix + '/closures', { warehouseId, month, version: 0, catchUp: true });
    await click(root, '反月结');
    await mocks.confirm.mock.calls[1][0].onOk();
    expect(mocks.post).toHaveBeenLastCalledWith(prefix + '/reversals', { warehouseId, month, version: 9 });
  });
  it('仅异常保留期初为负、期末为零的批次，导出沿用，切回隐藏零时退出异常筛选', async () => {
    const { root, query, find } = await mount('material');
    await query();
    const check = async (index: number) => {
      find('checkbox', index)['onUpdate:checked'](true);
      find('checkbox', index).onChange();
      await settle();
    };
    await check(0);
    expect(mocks.get.mock.lastCall?.[1].hideZero).toBe(true);
    mocks.get.mockResolvedValueOnce(response({ list: [{ ...fabric, opening: '-0.0000001100', closing: '0.000' }] }));
    await check(1);
    expect(find('checkbox').checked).toBe(false);
    const params = mocks.get.mock.lastCall?.[1];
    expect(params).toMatchObject({ warehouseId, month, abnormalOnly: true });
    expect(params.hideZero).toBeUndefined();
    await click(root, '导出');
    expect(mocks.download).toHaveBeenCalledWith(prefix + '/exports', params);
    find('table').customRow(find('table')['data-source'][0]).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    await settle();
    expect(content(root)).toContain('-0.00000011');
    await check(0);
    expect(find('checkbox', 1).checked).toBe(false);
    expect(mocks.get.mock.lastCall?.[1].abnormalOnly).toBeUndefined();
  });
  it('无期初权限时保留期末筛选且不提供异常筛选', async () => {
    mocks.denied.add('stockMaterialMonth.opening');
    const { root, find } = await mount('material');
    expect(content(root)).toContain('隐藏期末为零');
    expect(find('checkbox', 1)).toBeUndefined();
  });
  it('成品授权不能替代物料查询、导出、封账、反月结或字段权', async () => {
    for (const key of ['stock:materialMonth:export', 'stock:materialMonth:close', 'stock:materialMonth:reopen',
      'stockMaterialMonth.closed', 'stockMaterialMonth.closing', 'supplyInbound.binId', 'supplyInbound.color', 'material:accessory:query'])
      mocks.denied.add(key);
    const { root, query, find, button } = await mount('material');
    await query();
    expect(find('select').options).toHaveLength(1);
    expect(find('table')['data-source']).toHaveLength(1);
    for (const key of ['导出', '月结', '反月结']) expect(button(key)).toBeUndefined();
    expect(content(root)).not.toMatch(/试算|下一结账月/);
    expect(find('checkbox')).toBeUndefined();
    const columns = find('table').columns;
    for (const field of ['color', 'binName', 'closing', 'size', 'po', 'skuId'])
      expect(columns).not.toContainEqual(expect.objectContaining({ dataIndex: field }));
  });
  it.each(['stock:materialMonth:query', 'supply:inbound:inventory', 'supplyInbound.quantity', 'stockMaterialMonth.month',
    'basicWarehouse.name', 'stockMaterialMonth.warehouseName'])('缺少 %s 时不请求仓库和物料报表', async (key) => {
    mocks.denied.add(key);
    const { find } = await mount('material');
    expect(find('warehouse')).toBeUndefined();
    expect(mocks.get).not.toHaveBeenCalled();
  });
});

describe('成品月结报表', () => {
  it('品牌和子款支持独立筛选、预览和导出，规格主键不展示', async () => {
    const fields = { brandName: '松野', subItemCode: '0003', subItemName: '印花' };
    const skuId = '9007199254740994123';
    mocks.get.mockResolvedValueOnce(response({ list: [{ ...lot, ...fields, skuId }] }));
    const { root, find, query } = await mount();
    await click(root, '更多筛选');
    const fill = (label: string, value: string) =>
      all(root).find((n) => n.type === 'input' && n.props['aria-label'] === label)!.props['onUpdate:value'](value);
    fill('品牌', '松野');
    fill('子款号', ' 0003 ');
    fill('子款名', '印花');
    await query();
    expect(mocks.get).toHaveBeenCalledWith(api + '/page', expect.objectContaining(fields));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenCalledWith(api + '/exports', expect.objectContaining(fields));
    find('table').customRow(find('table')['data-source'][0]).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    await settle();
    for (const value of Object.values(fields)) expect(content(root)).toContain(value);
    expect(content(root)).not.toContain(skuId);
  });
  it('月结字段、成品台账和商品来源三重授权，列设置不能恢复无权列', async () => {
    mocks.denied.add('stockMonth.subItemCode').add('stockFinished.subItemName').add('productBrand.name');
    const { root, find, query } = await mount();
    await click(root, '更多筛选');
    await query();
    expect(all(root).filter((n) => n.type === 'input').map((n) => n.props['aria-label']).join()).not.toMatch(/品牌|子款/);
    const denied = ['brandName', 'subItemCode', 'subItemName', 'skuId'];
    const columns = find('table').columns;
    for (const key of denied) expect(columns).not.toContainEqual(expect.objectContaining({ dataIndex: key }));
    find('operator')['onUpdate:modelValue']([...columns, ...denied.map((dataIndex) => ({ dataIndex }))]);
    await settle();
    expect(find('table').columns).toEqual(columns);
  });
  it('仅查选中仓库，翻页、导出沿用已查询条件，重置保留分页条数', async () => {
    const { root, find, query } = await mount();
    expect(mocks.get).not.toHaveBeenCalled();
    expect(find('warehouse').type).toBe('stockMonthWarehouse');
    expect(find('operator')['table-id']).toBe(TABLE_ID_CONST.BUSINESS.STOCK_MONTH);
    await stockMonthApi.warehouses('成品');
    expect(mocks.get).toHaveBeenCalledWith(api + '/options/warehouseId', { keyword: '成品' });
    await click(root, '更多筛选');
    find('input')['onUpdate:value'](' 00041 ');
    find('input', 1)['onUpdate:value']('PO01');
    find('checkbox')['onUpdate:checked'](true);
    await query();
    expect(content(root)).toContain('试算');
    expect(find('table')['data-source'][0].id).toBe(lot.id);
    find('input')['onUpdate:value']('未提交');
    find('pagination').onChange(1, 20);
    await settle();
    find('pagination').onChange(2, 20);
    await settle();
    const conditions = { warehouseId, month, keyword: '00041', po: 'PO01', hideZero: true, pageSize: 20 };
    expect(mocks.get).toHaveBeenLastCalledWith(api + '/page', { ...conditions, pageNum: 2 });
    await click(root, '导出');
    expect(mocks.download).toHaveBeenCalledWith(api + '/exports', { ...conditions, pageNum: 1 });
    await click(root, '重置');
    expect(find('warehouse').value).toBeUndefined();
    expect(find('table')['data-source']).toEqual([]);
    await query();
    expect(mocks.get).toHaveBeenLastCalledWith(api + '/page', { warehouseId, month, pageNum: 1, pageSize: 20 });
    find('table').customRow(find('table')['data-source'][0]).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    await settle();
    expect(content(root)).toContain('00041');
    expect(content(root)).toContain('0.0000001');
    expect(content(root)).not.toContain('0.00000010');
    expect(content(root)).not.toContain(lot.id);
  });
  it('封账只提交仓库、月份、版本，连点只写一次，回读后跨年反月结', async () => {
    const { root, find, query, button } = await mount();
    find('input')['onUpdate:value']('00041');
    await query();
    expect(button('反月结')?.disabled).toBe(true);
    await click(root, '月结');
    const dialog = mocks.confirm.mock.calls[0][0];
    expect(dialog.content).toContain('成品一仓');
    expect(dialog.content).toContain('整仓');
    expect(mocks.post).not.toHaveBeenCalled();
    mocks.get.mockResolvedValueOnce(response({
      version: 3, closed: true, nextMonth: '2024-01', closedBy: '月结员',
      history: [{ operation: '月结', time: '2024-01-02 08:30:00' }],
    }));
    await Promise.all([dialog.onOk(), dialog.onOk()]);
    await settle();
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith(api + '/closures', { warehouseId, month, version: 0 });
    expect(content(root)).toContain('已月结');
    expect(content(root)).toContain('月结员');
    expect(content(root)).toContain('2024-01-02 08:30:00');
    expect(button('月结')?.disabled).toBe(true);
    await click(root, '反月结');
    await mocks.confirm.mock.calls[1][0].onOk();
    expect(mocks.post).toHaveBeenLastCalledWith(api + '/reversals', { warehouseId, month, version: 3 });
    expect(mocks.get).toHaveBeenCalledTimes(3);
  });
  it('月结操作取消后不能通过旧确认回调再次提交', async () => {
    const { root, query } = await mount();
    await query();
    await click(root, '月结');
    const first = mocks.confirm.mock.calls[0][0];
    first.onCancel();
    await click(root, '月结');
    first.afterClose();
    await first.onOk();
    expect(mocks.post).not.toHaveBeenCalled();
    await mocks.confirm.mock.calls[1][0].onOk();
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });
  it('未授予月结状态和历史时不推断试算、下一结账月或执行入口', async () => {
    mocks.denied.add('stockMonth.closed');
    mocks.denied.add('stockMonth.history');
    const { root, button, query } = await mount();
    mocks.get.mockResolvedValueOnce(response({ history: [{ operation: '月结', time: '2024-01-02 08:30:00' }] }));
    await query();
    expect(content(root)).not.toContain('试算');
    expect(content(root)).not.toContain('下一结账月');
    expect(content(root)).not.toContain('2024-01-02 08:30:00');
    expect(button('月结')).toBeUndefined();
    expect(button('反月结')).toBeUndefined();
    expect(button('导出')).toBeDefined();
  });
  it('本月仅试算、无流水不能月结、非最新封账月不能反月结', async () => {
    const { query, button } = await mount();
    const current = dayjs().format('YYYY-MM');
    mocks.get.mockResolvedValueOnce(response({ month: current, nextMonth: current }));
    await query(current);
    expect(button('月结')?.disabled).toBe(true);
    mocks.get.mockResolvedValueOnce(response({ nextMonth: undefined }));
    await query();
    expect(button('月结')?.disabled).toBe(true);
    mocks.get.mockResolvedValueOnce(response({ closed: true, nextMonth: '2024-02' }));
    await query();
    expect(button('反月结')?.disabled).toBe(true);
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it('仓库仅有查询范围时，月结、补结和反月结均不可执行', async () => {
    const { root, query, button } = await mount();
    mocks.get.mockResolvedValueOnce(response({ canOperate: false }));
    await query();
    expect(content(root)).toContain('当前仓库仅可查询');
    expect(button('月结')?.disabled).toBe(true);
    expect(button('导出')?.disabled).toBe(false);
    mocks.get.mockResolvedValueOnce(response({ canOperate: false, nextMonth: '2023-11' }));
    await query();
    expect(button('补结至所选月')?.disabled).toBe(true);
    mocks.get.mockResolvedValueOnce(response({ canOperate: false, closed: true, nextMonth: '2024-01' }));
    await query();
    expect(button('反月结')?.disabled).toBe(true);
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it('补结提示完整区间，失败只刷新不重发', async () => {
    const { root, query } = await mount();
    mocks.get.mockResolvedValueOnce(response({ nextMonth: '2022-12', version: 9 }));
    await query();
    await click(root, '补结至所选月');
    const dialog = mocks.confirm.mock.calls[0][0];
    expect(dialog.content).toContain('2022-12 至 2023-12');
    mocks.post.mockRejectedValueOnce(new Error('断网'));
    await dialog.onOk();
    await settle();
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith(api + '/closures', { warehouseId, month, version: 9, catchUp: true });
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });
  it('阻止旧仓响应覆盖新仓，确认后切换会话不写入', async () => {
    const { root, query } = await mount();
    let finish!: (value: ReturnType<typeof response>) => void;
    mocks.get.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await query();
    mocks.get.mockResolvedValueOnce(response({ warehouseName: '二仓' }));
    await query(month, '9007199254740993718');
    finish(response());
    await settle();
    expect(content(root)).toContain('二仓');
    expect(content(root)).not.toContain('成品一仓');
    await click(root, '月结');
    mocks.current = false;
    await mocks.confirm.mock.calls[0][0].onOk();
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it('隐藏无权字段和筛选，个人偏好不能恢复受限列，导出与封账操作独立', async () => {
    for (const key of ['stockMonth.closing', 'stockMonth.closedBy', 'stock:month:export', 'stock:month:close', 'stockFinished.po', 'productItem.colors', 'basic:location:query']) mocks.denied.add(key);
    const { root, query, find, button } = await mount();
    mocks.get.mockResolvedValueOnce(response({ closed: true, nextMonth: '2024-01', closedBy: '不可见姓名' }));
    await query();
    expect(button('导出')).toBeUndefined();
    expect(button('月结')).toBeUndefined();
    expect(button('反月结')?.disabled).toBe(false);
    expect(content(root)).not.toContain('不可见姓名');
    expect(find('checkbox')).toBeUndefined();
    const columns = find('table').columns;
    for (const key of ['id', 'po', 'closing', 'color', 'binName']) expect(columns).not.toContainEqual(expect.objectContaining({ dataIndex: key }));
    find('operator')['onUpdate:modelValue']([...columns, { dataIndex: 'closing' }]);
    await settle();
    expect(find('table').columns).toEqual(columns);
  });
  it.each(['stockMonth.month', 'stockMonth.warehouseName', 'stockFinished.eventTime', 'stockFinished.balance', 'product:item:query', 'stock:finished:query'])('缺少 %s 不加载仓库及报表', async (key) => {
    mocks.denied.add(key);
    const { find } = await mount();
    expect(find('warehouse')).toBeUndefined();
    expect(find('alert').message).toBeTruthy();
    expect(mocks.get).not.toHaveBeenCalled();
  });
});
