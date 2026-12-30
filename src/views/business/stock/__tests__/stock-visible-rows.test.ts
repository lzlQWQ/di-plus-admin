import { describe, expect, it, vi } from 'vitest';
import { click, settle } from '/@/test-utils/renderer';
import { access, mountGrid } from './selection-grid';
import Packing from '../packing/form.vue';
import Pieces from '/@/views/business/pieces/stock/form.vue';
import Frames from '/@/components/business/supply/inbound/frame-receipts.vue';

const api = vi.hoisted(() => ({
  detail: vi.fn(), action: vi.fn(), tickets: vi.fn(), options: vi.fn(), warehouses: vi.fn(), frameReceipts: vi.fn(),
}));
vi.mock('/@/api/business/stock/stock-api', () => ({ can: () => true, canView: () => true, stockApi: () => ({}), states: {} }));
vi.mock('/@/api/business/stock/packing/packing-api', () => ({ packingApi: api }));
vi.mock('/@/api/business/pieces/stock/stock-api', () => ({ pieceApi: api }));
vi.mock('/@/api/business/cutting/plan/plan-api', () => ({ cuttingApi: api }));
vi.mock('/@/api/business/supply/supply-api', () => ({ supplyApi: () => api }));
vi.mock('/@/api/business/supply/supply-meta', () => ({ labels: {} }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/partner/reference', () => ({ canReference: () => false }));

const first = '90071992547409921';
const second = '90071992547409922';
const third = '90071992547409923';
async function packing(extra = 0) {
  const boxes = [
    { id: first, boxCode: 'BOX-001', boxStatus: 'OPEN', quantity: 2 },
    { id: second, boxCode: 'BOX-002', boxStatus: 'SEALED', quantity: 3 },
    ...Array.from({ length: extra }, (_, index) => ({ id: '8' + index, boxCode: 'BOX-A' + index, boxStatus: 'OPEN', quantity: index + 4 })),
  ];
  api.detail.mockResolvedValue({ data: { id: '1', version: 0, kind: 'sale', status: 'DRAFT', boxes } });
  const page = mountGrid(Packing);
  await page.view.open('1');
  await settle();
  const boxCode = () => page.find('input').find((el) => el.props.placeholder === '扫描箱贴')?.props.value;
  return { ...page, boxCode };
}

describe('成品装箱与稽查', () => {
  it('箱贴标识保留，勾选后经工具栏切页，中文筛选后不能继续打开隐藏行，双击进入可见箱', async () => {
    const { root, table, check, button, filter, boxCode, find } = await packing();
    expect(table().columns.find((column: { dataIndex: string }) => column.dataIndex === 'boxCode').configurable).toBe(false);
    expect(table().rowSelection.type).toBe('radio');
    expect(button('进入扫码与稽查')?.disabled).toBe(true);
    await check([second]);
    await click(root, '进入扫码与稽查');
    expect(boxCode()).toBe('BOX-002');
    expect(find('tabs')[0].props['active-key']).toBe('items');
    await filter('boxStatus', '待装');
    expect(button('进入扫码与稽查')?.disabled).toBe(true);
    table().customRow(table().dataSource[0]).onDblclick({ detail: 2 });
    await settle();
    expect(boxCode()).toBe('BOX-001');
    expect(api.action).not.toHaveBeenCalled();
  });
  it('翻页和排序使箱贴离开当前页时清空单选，禁用扫码入口', async () => {
    const { table, find, check, sort, button } = await packing(10);
    await check([first]);
    find('pagination')[0].props.onChange(2, 10);
    await settle();
    expect(button('进入扫码与稽查')?.disabled).toBe(true);
    find('pagination')[0].props.onChange(1, 10);
    await settle();
    await check([first]);
    await sort('quantity');
    expect(button('进入扫码与稽查')?.disabled).toBe(false);
    await sort('quantity');
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    expect(button('进入扫码与稽查')?.disabled).toBe(true);
  });
  it('箱贴列缺少查看权限时不提供扫码入口或箱码筛选', async () => {
    access.denied.add('stockPacking.boxCode');
    const { button, table, boxCode } = await packing();
    expect(button('进入扫码与稽查')).toBeUndefined();
    expect(table().rowSelection).toBeUndefined();
    expect(table().columns.some((column: { dataIndex: string }) => column.dataIndex === 'boxCode')).toBe(false);
    expect(boxCode()).toBeUndefined();
  });
  it('改选其他箱前保护未提交的单件码，确认前保持当前箱和原输入', async () => {
    const { root, boxCode, find } = await packing();
    await click(root, 'BOX-001');
    const piece = () => find('input').find((el) => el.props.placeholder === '扫描单件码后按回车装箱')!.props;
    piece()['onUpdate:value']('ITEM-001');
    await settle();
    await click(root, 'BOX-002');
    expect(access.confirm).toHaveBeenCalledOnce();
    expect(boxCode()).toBe('BOX-001');
    expect(piece().value).toBe('ITEM-001');
    access.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(boxCode()).toBe('BOX-002');
    expect(api.action).not.toHaveBeenCalled();
  });
});

describe('收货和入库明细', () => {
  it.each(['cutIn', 'semiIn'])('%s 表头筛掉所有勾选后不回退到高亮行，新增时重置查排', async (kind) => {
    api.warehouses.mockResolvedValue({ data: [] });
    api.tickets.mockResolvedValue({ data: [first, second, third].map((id, index) => ({
      id, version: index, number: '工票-' + index, quantity: '10',
    })) });
    const { root, view, table, find, check, filter, button } = mountGrid(Pieces);
    await view.showModal(undefined, kind, undefined, undefined, true);
    await settle();
    async function add(id: string) {
      find('select').find((el) => el.props.onSelect)!.props.onSelect(id);
      await settle();
    }
    await add(first);
    await add(second);
    table().customRow(table().dataSource[1]).onClick({ detail: 1 });
    await check([first]);
    await filter('ticketNo', '工票-1');
    expect(button('移除所选工票')?.disabled).toBe(true);
    await add(third);
    expect(table().dataSource).toHaveLength(3);
    await check([first, second]);
    await filter('ticketNo', '工票-0');
    await click(root, '移除所选工票');
    await click(root, '清除查排');
    expect(table().dataSource.map((row: { ticketId: string }) => row.ticketId)).toEqual([second, third]);
    expect(access.error).not.toHaveBeenCalled();
  });

  it('多框入库只向已勾选且可见的同仓空白框填库位，仅移除仍可见的勾选框', async () => {
    api.options.mockImplementation(async (key: string, query: { keyword: string }) => ({
      data: key === 'sourceId' ? [{ value: '9' + query.keyword, label: '检验单' + query.keyword, remaining: '1.0000000001' }]
        : [{ value: first, label: '仓位-A' }, { value: second, label: '仓位-B' }],
    }));
    const { root, find, table, check, filter, button } = mountGrid(Frames, { allowed: true });
    await settle();
    for (const barcode of ['001', '002', '003', '004']) {
      const input = find('input')[0].props;
      input['onUpdate:value'](barcode);
      await input.onPressEnter();
      await settle();
    }
    find('select')[0].props.onChange(first);
    find('select')[3].props.onChange(second);
    await settle();
    expect(table().dataSource[1].binId).toBeUndefined();
    await check(['002', '003', '004']);
    await filter('barcode', '002');
    await click(root, '沿用首框库位（1）');
    await click(root, '清除查排');
    expect(table().dataSource.map((row: { binId: string }) => row.binId)).toEqual([first, first, undefined, second]);
    table().customRow(table().dataSource[1]).onClick({ detail: 1 });
    await check(['003']);
    await filter('barcode', '002');
    expect(button('移除所选')?.disabled).toBe(true);
    await click(root, '清除查排');
    await check(['003', '004']);
    await filter('barcode', '003');
    await click(root, '移除所选');
    await click(root, '清除查排');
    expect(table().dataSource.map((row: { barcode: string }) => row.barcode)).toEqual(['001', '002', '004']);
    expect(api.frameReceipts).not.toHaveBeenCalled();
  });
});
