import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { click, settle } from '/@/test-utils/renderer';
import { access, mountGrid } from './selection-grid';
import SourceBrowser from '../transport/source-browser.vue';
import TransportForm from '../transport/form.vue';
import TransportList from '../transport/list.vue';
import { sourceContext } from '../transport/source-selection';

const api = vi.hoisted(() => ({
  sources: vi.fn(), page: vi.fn(), detail: vi.fn(), save: vi.fn(), ticket: vi.fn(),
}));
vi.mock('/@/api/business/stock/transport/transport-api', () => ({ transportApi: api }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn() }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/file-preview/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, expose }) {
      expose({ detail: (_id: string, run: () => unknown) => run() });
      return () => h('company', attrs);
    },
  }),
}));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ searchable: ref([]), filters: ref({}), schema: ref() }),
}));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null, SearchOutlined: () => null, ReloadOutlined: () => null }));

const first = { value: '90071992547409921', label: '采购-A', available: '999999999999.123456' };
const second = { value: '90071992547409922', label: '采购-B', available: '0.000001' };
const third = {
  value: '90071992547409923', label: '采购-C', available: '10.000000', sourceParentKind: 'fabricPurchase', sourceParentId: '90071992547409888',
};
const context = { kind: 'AIR', type: 'PURCHASE' };
const prior = {
  id: '123', sourceType: 'PURCHASE', sourceId: first.value, sourceLabel: first.label, quantity: '9.2',
  rowExtensions: { ext_test: ['保留原值'] }, lineRemark: '运单原行',
};
const saved = {
  id: '8', version: 3, number: 'A003', kind: 'AIR', status: 'DRAFT', lines: [
    prior, { id: '124', sourceType: 'PURCHASE', sourceId: second.value, sourceLabel: second.label, quantity: second.available },
  ],
};

beforeEach(() => {
  api.sources.mockReset().mockResolvedValue({ data: [first, second, third] });
  api.page.mockReset();
  api.save.mockReset();
  api.detail.mockReset().mockResolvedValue({ data: saved });
});
async function browser(options: Record<string, unknown> = {}) {
  const add = vi.fn();
  const cancel = vi.fn();
  const page = mountGrid(SourceBrowser, { context, lines: [], original: [], onAdd: add, onCancel: cancel, ...options });
  await settle();
  async function search(term: string) {
    const props = page.find('input-search')[0].props;
    props['onUpdate:value'](term);
    await props.onSearch();
    await settle();
  }
  return { ...page, add, cancel, search };
}

describe('预约与装运来源', () => {
  it('按任务限定来源，预约须先有仓库，不接受派工来源及残留的跨类仓库', async () => {
    expect(sourceContext({ kind: 'DISPATCH' }, 'LOT')).toBeUndefined();
    expect(sourceContext({ kind: 'BOOKING' }, 'LOT')).toBeUndefined();
    expect(sourceContext({ kind: 'INBOUND', warehouseId: '3' }, 'LOT')).toBeUndefined();
    expect(sourceContext({ kind: 'AIR', warehouseId: '3' }, 'PURCHASE')).toEqual(context);
    const scope = sourceContext({ kind: 'BOOKING', warehouseId: '123' }, 'LOT');
    await browser({ context: scope });
    expect(api.sources).toHaveBeenCalledWith('LOT', '', '123');
  });

  const cabinet = { kind: 'CABINET', type: 'SALE' };
  const sale = { value: first.value, label: '销售-A', available: '10.000000', visibleRemaining: '6.000001' };
  const empty = { ...sale, value: second.value, label: '销售-B', visibleRemaining: '0' };

  it('按可见余量建议分批数量，零余量不再新增，恢复本草稿原行除外', async () => {
    const data = [sale, empty, { ...empty, value: third.value }];
    api.sources.mockResolvedValue({ data });
    const original = [{ id: '152', sourceType: 'SALE', sourceId: third.value, quantity: '3' }];
    const { root, table, check, add } = await browser({ context: cabinet, original });
    const disabled = (index: number) => table().rowSelection.getCheckboxProps(data[index]).disabled;
    expect([0, 1, 2].map(disabled)).toEqual([false, true, false]);
    const quantity = table().columns.find((c: { dataIndex: string }) => c.dataIndex === 'quantity');
    expect(data.map(quantity.headerValue)).toEqual(['6.000001', '—', '3']);
    await check(data.map(row => row.value));
    await click(root, '核对已选（2）');
    await click(root, '确认带入（2）');
    expect(api.sources).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenCalledExactlyOnceWith(cabinet, [sale, data[2]]);
  });

  it('不同查询的选择在确认时按原条件各复核一次，余量变化整批暂停且不清除其他有效勾选', async () => {
    const other = { ...empty, visibleRemaining: '1' };
    api.sources.mockResolvedValueOnce({ data: [sale] }).mockResolvedValueOnce({ data: [other] })
      .mockResolvedValueOnce({ data: [sale] }).mockResolvedValueOnce({ data: [{ ...other, visibleRemaining: '0' }] });
    const { root, check, add, search, table, find } = await browser({ context: cabinet });
    table().customRow(table().dataSource[0]).onDblclick({ detail: 2 });
    await settle();
    await search(' B ');
    await check([other.value]);
    find('input-search')[0].props['onUpdate:value']('未检索');
    await click(root, '核对已选（2）');
    await click(root, '确认带入（2）');
    expect(api.sources.mock.calls.map(call => call[1])).toEqual(['', 'B', '', 'B']);
    expect(add).not.toHaveBeenCalled();
    expect(table().rowSelection.selectedRowKeys).toEqual([sale.value]);
    expect(table().dataSource[0].visibleRemaining).toBe('0');
    expect(access.warning).toHaveBeenCalledWith(expect.stringContaining('余量已变化'));
  });

  it.each(['失效', '重复', '改属', '撤权'])('装箱计划确认遇到来源%s，不带入旧归属或重复数据', async reason => {
    const item = { ...sale, saleId: third.value, saleNumber: 'XS-101' };
    api.sources.mockResolvedValueOnce({ data: [item] });
    if (reason === '撤权') api.sources.mockRejectedValueOnce(new Error('权限已变化'));
    else api.sources.mockResolvedValueOnce({ data: reason === '重复' ? [item, item] : reason === '改属' ? [{ ...item, saleId: second.value }] : [] });
    const { root, check, add, button } = await browser({ context: { ...cabinet, type: 'PACKING' } });
    await check([item.value]);
    await click(root, '核对已选（1）');
    await click(root, '确认带入（1）');
    expect(add).not.toHaveBeenCalled();
    expect(api.sources).toHaveBeenCalledTimes(2);
    expect(button('核对已选（0）')?.disabled).toBe(true);
  });

  it('发货计划复核中关闭，迟到应答不回填', async () => {
    let finish!: (data: unknown) => void;
    api.sources.mockResolvedValueOnce({ data: [sale] }).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const { root, check, add, button, cancel } = await browser({ context: { kind: 'PLAN', type: 'ALLOCATE' } });
    await check([sale.value]);
    await click(root, '核对已选（1）');
    const task = button('确认带入（1）')!.onClick();
    await settle();
    await click(root, '取消');
    finish({ data: [sale] });
    await task;
    expect(cancel).toHaveBeenCalledOnce();
    expect(add).not.toHaveBeenCalled();
  });

  it('预装柜草稿的装运明细只提交本次建议量，原单和余量只读键不回传', async () => {
    const row = { ...saved, kind: 'CABINET', lines: [] };
    api.detail.mockResolvedValueOnce({ data: row });
    api.sources.mockResolvedValue({ data: [sale] });
    const { root, view, table, check } = mountGrid(TransportForm, { ids: ['8'] });
    await view.open('8');
    await settle();
    await click(root, '选择装运货品');
    await check([sale.value], 1);
    await click(root, '核对已选（1）');
    await click(root, '确认带入（1）');
    const line = { sourceType: 'SALE', sourceId: first.value, quantity: '6.000001' };
    expect(table().dataSource[0]).toMatchObject(line);
    api.save.mockResolvedValueOnce({ data: saved.id });
    api.detail.mockResolvedValueOnce({ data: { ...row, version: 4, lines: [{ ...line, id: '135', sourceLabel: sale.label }] } });
    await click(root, '保存草稿');
    expect(api.save.mock.calls[0][0]).toEqual({ id: '8', version: 3, lines: [line] });
  });

  it('重新带入已移除的装箱计划，恢复原行和备注但不恢复本次已不可见的销售引用', async () => {
    const item = { ...prior, sourceType: 'PACKING', sourceLabel: '计划-1', saleId: second.value, saleNumber: 'XS-88' };
    api.detail.mockResolvedValueOnce({ data: { ...saved, kind: 'CABINET', lines: [item] } });
    api.sources.mockResolvedValue({ data: [{ value: item.sourceId, label: item.sourceLabel, available: '11', visibleRemaining: '0' }] });
    const { root, view, table, check, find } = mountGrid(TransportForm, { ids: ['8'] });
    await view.open('8');
    await settle();
    await check([item.id]);
    await click(root, '移除所选');
    const type = find('select').find(el => el.props['aria-label'] === '来源类型')!.props;
    type['onUpdate:value']('PACKING');
    await settle();
    await click(root, '选择装运货品');
    await check([item.sourceId], 1);
    await click(root, '核对已选（1）');
    await click(root, '确认带入（1）');
    const restored = table().dataSource[0];
    expect(restored).toMatchObject({ id: item.id, quantity: item.quantity, lineRemark: item.lineRemark, rowExtensions: item.rowExtensions });
    expect(restored).not.toHaveProperty('saleId');
    expect(restored).not.toHaveProperty('saleNumber');
  });

  it('保留跨页、跨检索勾选和长键精度，核对页移除只影响当前可见勾选', async () => {
    const pageOne = Array.from({ length: 9 }, (_, index) => ({ ...first, value: '30' + index }));
    api.sources.mockResolvedValueOnce({ data: [first, ...pageOne, second] }).mockResolvedValueOnce({ data: [third] });
    const { root, find, check, table, search, filter, add } = await browser();
    await check([first.value]);
    find('pagination')[0].props.onChange(2, 10);
    await settle();
    expect(table().dataSource).toEqual([second]);
    await check([second.value]);
    await search(' C ');
    expect(api.sources).toHaveBeenLastCalledWith('PURCHASE', 'C', undefined);
    await check([third.value]);
    await click(root, '核对已选（3）');
    expect(table().dataSource).toEqual([first, second, third]);
    expect(add).not.toHaveBeenCalled();
    await check([first.value, third.value]);
    await filter('label', '采购-C');
    await click(root, '移除本页所选（1）');
    await click(root, '确认带入（2）');
    expect(add).not.toHaveBeenCalled();
    expect(table().dataSource).toEqual([first, second]);
    await click(root, '确认带入（2）');
    expect(add).toHaveBeenCalledWith(context, [first, second]);
  });

  it('候选跨页累加，核对时翻页和改变条数均清空待移除项，仅移除本页仍勾选的货品', async () => {
    const data = Array.from({ length: 12 }, (_, i) => ({ ...first, value: '900719925474099' + i, label: '采购-' + i }));
    api.sources.mockResolvedValueOnce({ data });
    const { root, table, find, check, button, add } = await browser();
    async function page(at: number, size = 10) {
      find('pagination')[0].props.onChange(at, size);
      await settle();
    }
    // 模拟 Ant 未开启 preserveSelectedRowKeys 时，全选只回传当前表格持有的键。
    const checkPage = () => check(table().dataSource.map((item: typeof first) => item.value));
    await checkPage();
    await page(2);
    await checkPage();
    await click(root, '核对已选（12）');
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    await check([data[0].value]);
    await page(2);
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    expect(button('移除本页所选（0）')?.disabled).toBe(true);
    await checkPage();
    expect(button('移除本页所选（2）')?.disabled).toBe(false);
    await page(1, 20);
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    expect(button('移除本页所选（0）')?.disabled).toBe(true);
    await check([data[0].value]);
    await page(1, 10);
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    await page(2);
    await check([data[11].value]);
    await click(root, '移除本页所选（1）');
    await click(root, '确认带入（11）');
    expect(add).toHaveBeenCalledWith(context, data.slice(0, 11));
  });

  it('仅同类同来源禁选，零量和空量禁选，全选超限整批不改并允许取消', async () => {
    api.sources.mockResolvedValueOnce({ data: [first, second, third, { ...first, value: '4', available: '0' }, { value: '5', label: '空' }] });
    const lines = [
      { sourceType: 'PURCHASE', sourceId: first.value }, { sourceType: 'SALE', sourceId: second.value },
      ...Array.from({ length: 47 }, (_, index) => ({ sourceType: 'PURCHASE', sourceId: '80' + index })),
    ];
    const { root, table, check, add, cancel } = await browser({ lines });
    const disabled = (index: number) => table().rowSelection.getCheckboxProps(table().dataSource[index]).disabled;
    expect([0, 1, 2, 3, 4].map(disabled)).toEqual([true, false, false, true, true]);
    await check([second.value, third.value]);
    expect(access.warning).toHaveBeenCalledWith(expect.stringContaining('50'));
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    await check([second.value]);
    expect(disabled(2)).toBe(true);
    await click(root, '取消');
    expect(cancel).toHaveBeenCalledOnce();
    expect(add).not.toHaveBeenCalled();
    expect(lines).toHaveLength(49);
  });

  it('乱序响应不覆盖新结果，来源量变化必须重选，失效会话不能带入', async () => {
    let finish!: (data: unknown) => void;
    api.sources.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const { root, search, check, table, add, cancel } = await browser();
    await search('A');
    finish({ data: [third] });
    await settle();
    expect(table().dataSource).toEqual([first, second, third]);
    await check([first.value]);
    api.sources.mockResolvedValueOnce({ data: [{ ...first, available: '8' }] });
    await search('A');
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    await check([first.value]);
    await click(root, '核对已选（1）');
    access.current = false;
    await click(root, '确认带入（1）');
    expect(add).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('同名同量的来源归属变更后不可沿用旧引用', async () => {
    const { check, table, search, button } = await browser();
    await check([third.value]);
    api.sources.mockResolvedValueOnce({ data: [{ ...third, sourceParentId: '90071992547409889' }] });
    await search('采购-C');
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    expect(button('核对已选（0）')?.disabled).toBe(true);
  });

  it('查询失败保留已选但暂停带入，重试成功后才能继续核对', async () => {
    const { root, search, check, button, add } = await browser();
    await check([first.value]);
    api.sources.mockRejectedValueOnce(new Error('查询失败'));
    await search('A');
    expect(button('核对已选（1）')?.disabled).toBe(true);
    await click(root, '重试');
    await click(root, '核对已选（1）');
    await click(root, '确认带入（1）');
    expect(add).toHaveBeenCalledWith(context, [first]);
  });

  it('草稿按排序后的行键移除，关闭浏览框不改草稿，重新带入恢复原行，新行只在保存时提交', async () => {
    const { root, view, table, sort, check, find } = mountGrid(TransportForm, { ids: ['8'] });
    await view.open('8');
    await settle();
    await sort('quantity');
    expect(table().dataSource[0].id).toBe('124');
    await check([table().dataSource[1].rowKey]);
    await click(root, '移除所选');
    expect(table().dataSource.map((row: { id: string }) => row.id)).toEqual(['124']);
    await click(root, '选择装运货品');
    await check([first.value, third.value], 1);
    find('modal')[0].props.onCancel();
    await settle();
    expect(table().dataSource).toHaveLength(1);
    await click(root, '选择装运货品');
    await check([first.value, third.value], 1);
    await click(root, '核对已选（2）');
    expect(table(1).columns.find((c: { dataIndex: string }) => c.dataIndex === 'quantity').headerValue(first)).toBe(prior.quantity);
    await click(root, '确认带入（2）');
    const rows = table().dataSource;
    expect(rows[1]).toMatchObject(prior);
    expect(rows[2]).toMatchObject({
      sourceId: third.value, quantity: third.available, sourceParentKind: third.sourceParentKind, sourceParentId: third.sourceParentId,
    });
    expect(api.save).not.toHaveBeenCalled();
    await check([rows[2].rowKey]);
    api.save.mockResolvedValueOnce({ data: saved.id });
    api.detail.mockResolvedValueOnce({ data: { ...saved, version: 7, lines: [...saved.lines, {
      id: '125', sourceType: 'PURCHASE', sourceId: third.value, sourceLabel: third.label, quantity: third.available,
    }] } });
    await click(root, '保存草稿');
    expect(api.save.mock.calls[0][0]).toEqual({
      id: '8', version: 3, lines: [{ id: '124' }, { id: '123' }, { sourceType: 'PURCHASE', sourceId: third.value, quantity: third.available }],
    });
    expect(find('panel')[0].props.dirty).toBe(false);
    expect(table().rowSelection.selectedRowKeys).toEqual(['125']);
    expect(table().dataSource[2].id).toBe('125');
    await click(root, '移除所选');
    api.save.mockResolvedValueOnce({ data: saved.id });
    api.detail.mockResolvedValueOnce({ data: { ...saved, version: 8 } });
    await click(root, '保存草稿');
    expect(api.save.mock.calls[1][0]).toMatchObject({ id: '8', version: 7, lines: [{ id: '123' }, { id: '124' }] });
    expect(find('panel')[0].props.dirty).toBe(false);
  });

  it('缺少装运数量编辑权时无选货和移除入口，不能发起来源请求', async () => {
    access.denied.add('stockTransport.edit.quantity');
    const { view, button } = mountGrid(TransportForm, { ids: ['8'] });
    await view.open('8');
    await settle();
    expect(button('选择装运货品')).toBeUndefined();
    expect(button('移除所选')).toBeUndefined();
    expect(api.sources).not.toHaveBeenCalled();
  });

  it('筛选过程中返回的旧票据不再显示', async () => {
    const booking = { ...saved, kind: 'BOOKING', status: 'APPROVED' };
    let finish!: (data: unknown) => void;
    api.page.mockResolvedValueOnce({ data: { total: 1, list: [booking] } }).mockResolvedValueOnce({ data: { total: 0, list: [] } });
    api.ticket.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const { button, check, filter, find } = mountGrid(TransportList);
    await settle();
    await check(['8']);
    const pending = button('打印预约票')!.onClick();
    await filter('status', '草稿');
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ headerFilters: [{ field: 'status', value: '草稿' }] }));
    finish({ data: booking });
    await pending;
    await settle();
    expect(find('article')).toHaveLength(0);
  });

  it('列表表头按中文筛选时清理隐藏的当前行和勾选，详情翻页只含可见行', async () => {
    api.page.mockResolvedValueOnce({ data: { total: 2, list: [saved, { ...saved, kind: 'BOOKING', id: '9', number: 'B006' }] } })
      .mockResolvedValueOnce({ data: { total: 1, list: [saved] } });
    const { root, table, button, check, filter, find } = mountGrid(TransportList);
    await settle();
    table().customRow(table().dataSource[1]).onClick({ detail: 1 });
    await check(['9']);
    expect(button('提交')).toBeDefined();
    await filter('kind', '空运');
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ headerFilters: [{ field: 'kind', value: '空运' }] }));
    expect(table().dataSource).toEqual([saved]);
    expect(button('提交')).toBeUndefined();
    expect(button('详情')?.disabled).toBe(true);
    expect(find('company')[0].props.targets).toEqual([]);
    await check(['8']);
    await click(root, '详情');
    expect(find('panel')[0].props.navigation.position).toBe('1 / 1');
  });

  it('表头跨页查询并由服务端排序计数，保留查询区、扩展条件和翻页条数，重置一次清空', async () => {
    const match = { ...saved, id: '31', number: 'A031', destination: '宁波北仑港' };
    const next = { ...saved, id: '32', number: 'A032', destination: '宁波北仑港' };
    api.page.mockResolvedValueOnce({ data: { total: 35, list: [saved] } })
      .mockResolvedValueOnce({ data: { total: 35, list: [{ ...saved, id: '21' }] } })
      .mockResolvedValueOnce({ data: { total: 21, list: [match] } })
      .mockResolvedValueOnce({ data: { total: 21, list: [next, match] } })
      .mockResolvedValueOnce({ data: { total: 21, list: [match] } })
      .mockResolvedValueOnce({ data: { total: 35, list: [saved] } });
    const { root, find, table, filter, sort } = mountGrid(TransportList);
    await settle();
    const pager = () => find('pagination')[0].props;
    const params = () => api.page.mock.calls.at(-1)![0];
    pager().onChange(3, 10);
    await settle();
    expect(params().pageNum).toBe(3);
    const base = { number: 'A', status: 'DRAFT', kind: 'AIR', extensionFilter: '{"ext_10003":["冬装"]}' };
    Object.assign(find('form')[0].props.model, base);
    await filter('destination', '北仑港');
    const filters = [{ field: 'destination', value: '北仑港' }];
    expect(params()).toMatchObject({ ...base, pageNum: 1, pageSize: 10, headerFilters: filters });
    expect(pager().total).toBe(21);
    expect(table().dataSource).toEqual([match]);
    await sort('number');
    const headerSort = { field: 'number', asc: true };
    expect(params()).toMatchObject({ ...base, pageNum: 1, headerFilters: filters, headerSort });
    expect(table().dataSource).toEqual([next, match]);
    pager().onChange(2, 10);
    await settle();
    expect(params()).toMatchObject({ ...base, pageNum: 2, headerFilters: filters, headerSort });
    await click(root, '重置');
    expect(api.page).toHaveBeenCalledTimes(6);
    expect(params()).toMatchObject({ pageNum: 1, pageSize: 10 });
    for (const key of [...Object.keys(base), 'headerFilters', 'headerSort']) expect(params()[key]).toBeUndefined();
    expect(pager().total).toBe(35);
  });

  it('未授权列不呈现，晚返回的表头查询不能覆盖重置结果', async () => {
    access.denied.add('stockTransport.reference');
    let finish!: (data: unknown) => void;
    api.page.mockResolvedValueOnce({ data: { total: 2, list: [saved] } })
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce({ data: { total: 2, list: [saved] } });
    const { root, find, filter, table } = mountGrid(TransportList);
    await settle();
    expect(table().columns.some((column: { dataIndex: string }) => column.dataIndex === 'reference')).toBe(false);
    await filter('number', 'A001');
    expect(table().loading).toBe(true);
    await click(root, '重置');
    finish({ data: { total: 0, list: [] } });
    await settle();
    expect(table().dataSource).toEqual([saved]);
    expect(find('pagination')[0].props.total).toBe(2);
    expect(table().loading).toBe(false);
  });
});
