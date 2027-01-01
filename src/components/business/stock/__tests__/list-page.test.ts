import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import List from '/@/components/business/stock/list.vue';

import { canCreateStock, canQuoteSale, canScanStock, transferIssue, transferTarget } from '../document-permissions';
import { rollLabels } from '../roll-label';
import { stockApi, type Kind } from '/@/api/business/stock/stock-api';

const mocks = vi.hoisted(() => ({ page: vi.fn(), post: vi.fn(), open: vi.fn(), denied: new Set<string>(), searchable: false }));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.page, postRequest: mocks.post, putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (perm: string) => !mocks.denied.has(perm),
    canEditField: (name: string, field: string) => !mocks.denied.has(name + '.write.' + field),
    canViewField: (name: string, field: string) => !mocks.denied.has(name + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn(), error: vi.fn() },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
  theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  DownOutlined: () => null,
  UpOutlined: () => null,
  SearchOutlined: () => null,
  ReloadOutlined: () => null,
  PlusOutlined: () => null,
}));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ searchable: ref(mocks.searchable ? [{ field: { code: 'ext_1' } }] : []), activeCount: ref(0), filters: ref({}), schema: ref() }),
}));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: container('defaults') }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ detail: (_: string, open: () => void) => open() });
      return () => h('design', ctx.attrs);
    },
  }),
}));
vi.mock('/@/components/business/stock/components/entry-field.vue', () => ({ default: container('reference') }));
vi.mock('/@/components/business/stock/StockExcel.vue', () => ({ default: container('excel') }));
vi.mock('/@/components/business/stock/form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ open: (args: object) => mocks.open(ctx.attrs.kind, args) });
      return () => h('editor', ctx.attrs);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));

vi.mock('/@/components/business/stock/components/roll-labels.vue', () => ({ default: container('print') }));
// 保留配比按钮与列表选中状态，关闭的面板不挂载到内存渲染器之外。
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({ setup: () => () => null }),
}));
const approved = { id: '9007199254740993123', number: 'X-002', version: 0, status: 'APPROVED' };
const impact = ({ id, version }: { id: string; version: number }) => ({
  ok: true,
  data: { id, version, lineCount: 1, followUp: 'VOID_TO_RELEASE', statusAfter: 'APPROVED' },
});
const data = (number: string) => ({ data: { list: [{ ...approved, number }], total: 100 } });
let cleanup: (() => void) | undefined;
async function mount(kind: Kind = 'transfer') {
  const app = renderer.createApp(List, { kind });
  for (const name of [
    'form',
    'form-item',
    'alert',
    'radio-group',
    'radio-button',
    'card',
    'row',
    'space',
    'range-picker',
    'dropdown',
    'menu',
    'menu-item',
    'input-number',
    'checkbox',
    'select',
    'popconfirm',
    'input',
    'button',
    'list',
    'list-item',
    'modal',
    'pagination',
    'tag',
  ])
    app.component('a-' + name, container(name));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  return { root, find: (name: string) => all(root).find((el) => el.type === name)!.props };
}
beforeEach(() => {
  mocks.searchable = false;
  mocks.denied.clear();
  mocks.page.mockReset().mockResolvedValue(data(approved.number));
  mocks.open.mockClear();
  mocks.post.mockReset().mockResolvedValue({});
});
afterEach(() => cleanup?.());
describe('库存列表交互', () => {
  it('动态筛选按原生 v-show 切换显隐，同一筛选组件保留在列表中', async () => {
    mocks.searchable = true;
    const { root } = await mount();
    const filters = () => all(root).find(item => item.type === 'filters')!;
    const original = filters();
    expect(original.style?.display).toBe('none');
    await click(root, '动态筛选');
    expect(filters()).toBe(original);
    expect(filters().style?.display).toBe('');
    await click(root, '动态筛选');
    expect(filters()).toBe(original);
    expect(filters().style?.display).toBe('none');
  });

  it.each([
    ['DRAFT', 'approve', '审核'],
    ['APPROVED', 'post', '过账'],
    ['POSTED', 'reverse', '冲销'],
    ['APPROVED', 'void', '作废'],
  ])('多张调拨单一起%s %s，只提交一次原单主键和版本', async (status, action, label) => {
    const rows = [{ ...approved, status }, { ...approved, status, version: 9, id: '9007199254740993124' }];
    mocks.page.mockResolvedValueOnce({ data: { list: rows, total: rows.length } });
    const { root, find } = await mount();
    find('table').rowSelection.onChange(rows.map((row) => row.id));
    await settle();
    if (action === 'reverse') {
      for (const row of rows) mocks.page.mockResolvedValueOnce(impact(row));
    }
    await click(root, label);
    if (action === 'reverse') {
      expect(mocks.page.mock.calls.filter(([url]) => url.endsWith('/reverse-impact'))).toEqual(
        rows.map(({ id, version }) => ['/admin/stock/transfer/' + id + '/reverse-impact', { version }]),
      );
    }
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith('/admin/stock/transfer/batch-transitions/' + action, {
      documents: rows.map(({ id, version }) => ({ id, version })),
    });
  });

  it('后一张调拨单影响核对版本已变，整批均不发起冲销', async () => {
    const first = { ...approved, status: 'POSTED' };
    const second = { ...first, id: '9007199254740993124', version: 9 };
    mocks.page.mockResolvedValueOnce({ data: { list: [first, second], total: 2 } });
    const { root, find } = await mount();
    find('table').rowSelection.onChange([first.id, second.id]);
    await settle();
    mocks.page.mockResolvedValueOnce(impact(first)).mockResolvedValueOnce(impact({ ...second, version: 10 }));
    await click(root, '冲销');
    expect(mocks.page).toHaveBeenCalledWith('/admin/stock/transfer/' + second.id + '/reverse-impact', { version: 9 });
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('多张调拨提交结果未明时刷新状态，不逐单重放', async () => {
    const rows = [approved, { ...approved, id: '9007199254740993124' }];
    mocks.page.mockResolvedValueOnce({ data: { list: rows, total: rows.length } });
    mocks.post.mockRejectedValueOnce(new Error('连接中断'));
    const { root, find } = await mount();
    find('table').rowSelection.onChange(rows.map((row) => row.id));
    await settle();
    const before = mocks.page.mock.calls.length;
    await click(root, '过账');
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.page).toHaveBeenCalledTimes(before + 1);
  });

  it.each([
    ['allocate', 'sale', '转销售出库'],
    ['sale', 'salereturn', '转客户退货'],
  ] as const)('%s 多选同仓同客户过账单，按目标模块授权打开新单草稿', async (kind, target, label) => {
    const row = { ...approved, status: 'POSTED', warehouseId: '23', customerId: '12' };
    const list = [row, { ...row, id: '9007199254740993124' }];
    mocks.page.mockResolvedValueOnce({ data: { list, total: 2 } });
    const { root, find } = await mount(kind);
    find('table').rowSelection.onChange(list.map((r) => r.id));
    await settle();
    await click(root, label);
    expect(mocks.open).toHaveBeenCalledWith(target, { sources: list });
    expect(mocks.post).not.toHaveBeenCalled();
    expect(transferIssue([row, { ...row, customerId: '13' }])).toContain('同一客户');
    expect(transferIssue([row, { ...row, warehouseId: '24' }])).toContain('同一仓库');
    expect(transferIssue([approved])).toContain('已过账');
    expect(transferIssue(Array(51).fill(row))).toContain('50');
    for (const key of ['stock:' + target + ':transfer', 'stock:' + kind + ':query', 'stock:' + target + ':add',
      'stock' + target[0].toUpperCase() + target.slice(1) + '.available']) {
      mocks.denied.add(key);
      expect(transferTarget(kind)).toBeUndefined();
      mocks.denied.delete(key);
    }
  });
  it.each([['POSTED', 'close', '关闭余量'], ['CLOSED', 'reopen', '恢复余量']])('配货 %s 独立操作，带原版本号', async (status, operation, label) => {
    mocks.page.mockResolvedValueOnce({ data: { list: [{ ...approved, status }], total: 1 } });
    const { root, find } = await mount('allocate');
    find('table').rowSelection.onChange([approved.id]);
    await settle();
    await click(root, label);
    expect(mocks.post).toHaveBeenCalledWith('/admin/stock/allocate/transitions/' + operation, { id: approved.id, version: 0 });
  });
  it('条码选批和选用价格分别复核档案来源权限', () => {
    expect(canScanStock('sale')).toBe(true);
    expect(canScanStock('roll')).toBe(false);
    expect(canQuoteSale()).toBe(true);
    for (const key of ['stockSale.color', 'product:barcode:query', 'productBarcode.barcode', 'productBarcode.disabledFlag', 'productItem.skus']) {
      mocks.denied.add(key);
      expect(canScanStock('sale')).toBe(false);
      mocks.denied.delete(key);
    }
    for (const key of ['product:customerPrice:quote', 'productCustomerPrice.source', 'productCustomerPrice.price', 'customer.priceType', 'productItem.colors']) {
      mocks.denied.add(key);
      expect(canQuoteSale()).toBe(false);
      mocks.denied.delete(key);
    }
  });
  it.each([
    ['factoryreject', 'factoryName', true],
    ['allocate', 'customerName', false],
    ['salereturn', 'customerName', true],
  ] as const)('%s 列表展示授权往来单位与金额，过账保留原始版本', async (kind, party, priced) => {
    const { root, find } = await mount(kind);
    const keys = find('operator')['model-value'].map((column: { dataIndex: string }) => column.dataIndex);
    expect(keys).toContain(party);
    expect(keys.includes('totalAmount')).toBe(priced);
    expect(mocks.page).toHaveBeenCalledWith('/admin/stock/' + kind + '/page', expect.objectContaining({ pageNum: 1 }));
    await click(root, '新建');
    expect(mocks.open).toHaveBeenCalledWith(kind, {});
    find('table').rowSelection.onChange([approved.id]);
    await settle();
    await click(root, '过账');
    expect(mocks.post).toHaveBeenCalledWith('/admin/stock/' + kind + '/transitions/post', { id: approved.id, version: 0 });
  });
  it.each(['factoryreject', 'salereturn'] as const)('%s 转单与审核分权，缺转单权保留查看和独立过账', async (kind) => {
    mocks.denied.add('stock:' + kind + ':transfer');
    const { root } = await mount(kind);
    expect(content(root)).not.toMatch(/新建|复制新增/);
    expect(content(root)).toContain('过账');
  });
  it('成品入库单转单授权与列表查看独立，报工来源撤权后禁止新建', async () => {
    expect(canCreateStock('selfin')).toBe(true);
    mocks.denied.add('supplyProgress.rejected');
    expect(canCreateStock('selfin')).toBe(false);
    mocks.denied.clear();
    mocks.denied.add('stock:selfin:transfer');
    const { root, find } = await mount('selfin');
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'reason' }));
    expect(content(root)).not.toMatch(/新建|复制新增/);
    expect(content(root)).toContain('详情');
  });
  it('默认条件、动态筛选、翻页与导出使用相同查询快照，重置保留每页条数', async () => {
    const { find, root } = await mount();
    find('filters').onChange('{"quantity":["0"]}');
    find('defaults').onApply({ status: 'APPROVED', keyword: 'X-', beginDate: '2026-12-25', endDate: '2026-12-28' });
    await settle();
    const filters = { status: 'APPROVED', keyword: 'X-', dateStart: '2026-12-25', dateEnd: '2026-12-28', extensionFilter: '{"quantity":["0"]}' };
    expect(find('excel').query).toMatchObject(filters);
    find('input')['onUpdate:value']('未提交');
    find('pagination').onChange(1, 20);
    await settle();
    find('pagination').onChange(2, 20);
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/stock/transfer/page', expect.objectContaining({ ...filters, pageNum: 2, pageSize: 20 }));
    await click(root, '重置');
    expect(find('excel').query).toMatchObject({
      status: undefined,
      keyword: undefined,
      dateStart: undefined,
      dateEnd: undefined,
      extensionFilter: undefined,
    });
    expect(find('pagination').current).toBe(1);
    expect(find('pagination')['page-size']).toBe(20);
  });
  it('固定列按服务端表头查排，翻页及导出使用同一组已执行条件，隐藏列和重置清理条件', async () => {
    const { find, root } = await mount();
    const table = find('table');
    expect(table.columns.every((column: { headerQuery: boolean }) => column.headerQuery === true)).toBe(true);
    table.query.headerFilters = [{ field: 'targetWarehouseName', value: '主仓' }];
    table.query.headerSort = { field: 'totalQuantity', asc: false };
    table.onQueryChange();
    await settle();
    const headers = { headerFilters: [{ field: 'targetWarehouseName', value: '主仓' }], headerSort: { field: 'totalQuantity', asc: false } };
    expect(find('excel').query).toMatchObject(headers);
    find('pagination').onChange(2, find('pagination')['page-size']);
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/stock/transfer/page', expect.objectContaining({ ...headers, pageNum: 2 }));
    find('operator')['onUpdate:modelValue'](table.columns.filter((column: { dataIndex: string }) => column.dataIndex !== 'targetWarehouseName'));
    await settle();
    expect(find('excel').query).toMatchObject({ headerFilters: [], headerSort: headers.headerSort });
    await click(root, '重置');
    expect(find('excel').query).toMatchObject({ headerFilters: undefined, headerSort: undefined });
  });
  it('查询时较早的响应最后返回也不可覆盖新结果', async () => {
    const { find } = await mount();
    let release!: (value: unknown) => void;
    mocks.page.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    find('form').onFinish();
    find('input')['onUpdate:value']('X-');
    find('form').onFinish();
    await settle();
    release(data('过期'));
    await settle();
    expect(find('table')['data-source'][0].number).toBe(approved.number);
    expect(find('excel').query.keyword).toBe('X-');
  });

  it('按仓库筛选保留长主键，重置后不再带入仓库', async () => {
    const { find, root } = await mount();
    expect(find('reference')).toHaveProperty('warehouse-filter');
    expect(find('reference').field).toBe('warehouseId');
    find('reference').onChange(approved.id, { label: '样例仓' });
    await settle();
    expect(find('excel').query.warehouseId).toBe(approved.id);
    await click(root, '重置');
    expect(find('excel').query.warehouseId).toBeUndefined();
  });
  it('调拨可按版本过账，详情与复制均保留主键', async () => {
    const { find, root } = await mount();
    find('table').rowSelection.onChange([approved.id]);
    await settle();
    await click(root, '详情');
    expect(mocks.open).toHaveBeenCalledWith('transfer', { id: approved.id, ids: [approved.id] });
    await click(root, '复制新增');
    expect(mocks.open).toHaveBeenCalledWith('transfer', { id: approved.id, copy: true });
    await click(root, '过账');
    expect(mocks.post).toHaveBeenCalledWith('/admin/stock/transfer/transitions/post', { id: approved.id, version: 0 });
  });
  it('无客户查询权和价格查看权时，不显示受限列、金额或新建入口', async () => {
    mocks.denied.add('customer:archive:query');
    mocks.denied.add('stockSale.price');
    mocks.denied.add('stockSale.unit');
    mocks.denied.add('stock:sale:post');
    const { find, root } = await mount('sale');
    const keys = find('operator')['model-value'].map((c: { dataIndex: string }) => c.dataIndex);
    expect(keys).not.toContain('customerName');
    expect(keys).not.toContain('totalAmount');
    expect(keys).not.toContain('totalQuantity');
    expect(content(root)).not.toContain('新建');
    expect(
      all(root)
        .filter((el) => el.type === 'button')
        .map(content)
    ).not.toContain('过账');
  });
  it('安全库存只需审核，不能过账、冲销，无任一商品写权不能新建或整单导入', async () => {
    mocks.denied.add('stockSafetyCreate.write.styleId');
    expect(canCreateStock('safety')).toBe(true);
    mocks.denied.add('stockSafetyCreate.write.materialId');
    expect(canCreateStock('safety')).toBe(false);
    const { root } = await mount('safety');
    expect(content(root)).not.toMatch(/新建|过账|冲销/);
  });
  it('卷标打印需有导出权、卷号和明细可见，按过账记录版本生成，保留卷号及高精度数量', async () => {
    const current = { ...approved, status: 'POSTED' };
    const detail = { ...current, lines: [{ barcode: '0008', quantity: '0.00000011', unit: '米', materialName: '已限制', color: '红色' }] };
    expect(rollLabels(detail, current)).toEqual([{ code: '0008', quantity: '0.00000011 米', material: '已限制', description: '红色' }]);
    mocks.denied.add('stockRoll.materialId');
    expect(rollLabels(detail, current)).toEqual([{ code: '0008', quantity: '0.00000011', material: '', description: '' }]);
    expect(rollLabels({ ...detail, version: 1 }, current)).toEqual([]);
    expect(rollLabels({ ...detail, status: 'APPROVED' }, current)).toEqual([]);
    for (const key of ['stock:roll:export', 'stockRoll.barcode', 'stockRoll.lines']) {
      mocks.denied.add(key);
      expect(rollLabels(detail, current)).toEqual([]);
      mocks.denied.delete(key);
    }
    await stockApi('roll').detail(current.id, true);
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/stock/roll/' + current.id, { print: true });
  });
});
