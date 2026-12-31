import { describe, expect, it, vi } from 'vitest';
import { click, settle } from '/@/test-utils/renderer';
import { access, mountGrid } from './selection-grid';
import Packing from '../packing/form.vue';
import { PAGE_SIZE } from '/@/constants/common-const';
import Incoming from '../incoming/form.vue';
import Pieces from '/@/views/business/pieces/stock/form.vue';
import Frames from '/@/components/business/supply/inbound/frame-receipts.vue';

const api = vi.hoisted(() => ({
  detail: vi.fn(), action: vi.fn(), tickets: vi.fn(), options: vi.fn(), warehouses: vi.fn(), frameReceipts: vi.fn(),
  cutInBatch: vi.fn(), semiInBatch: vi.fn(), update: vi.fn(), page: vi.fn(),
}));
const stock = vi.hoisted(() => ({ page: vi.fn(), detail: vi.fn() }));
const incoming = vi.hoisted(() => ({ queryDetail: vi.fn(), ship: vi.fn(), update: vi.fn() }));
vi.mock('/@/api/business/stock/incoming/incoming-api', () => ({ incomingApi: incoming }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: () => null }));
const referenceGet = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: referenceGet, postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/api/business/stock/stock-api', async (load) => ({
  ...(await load<typeof import('/@/api/business/stock/stock-api')>()),
  can: () => true, canView: () => true, stockApi: () => stock, states: {},
}));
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
  const doc = { id: first, number: 'XS-18', status: 'DRAFT', version: 1 };
  const next = { ...doc, id: second, number: 'XS-19' };
  const plan = { id: third, number: 'PK-11', kind: 'sale', status: 'HELD', documentId: first, documentNumber: doc.number };
  async function chooseSource() {
    stock.page.mockResolvedValue({ data: { list: [doc, next], total: 2 } });
    stock.detail.mockImplementation(async (id: string) => ({ data: {
      ...(id === first ? doc : next), lines: [{ quantity: '3', unit: '件', skuId: third }],
    } }));
    const page = mountGrid(Packing);
    await page.view.open();
    await settle();
    page.find('select')[0].props['onUpdate:value']('sale');
    await settle();
    await page.find('input-search')[0].props.onSearch();
    await settle();
    const choose = async (id: string) => {
      page.find('radio-group')[0].props['onUpdate:value'](id);
      await settle();
    };
    return { ...page, choose };
  }

  it('选取销售单后识别已挂起的真实装箱计划，换单不沿用同号线索', async () => {
    api.page.mockResolvedValue({ data: { list: [plan], total: 1 } });
    const { choose, button, find } = await chooseSource();
    await choose(first);
    expect(api.page).toHaveBeenCalledWith({ documentNumber: 'XS-18', pageNum: 1, pageSize: PAGE_SIZE });
    expect(button('生成装箱计划')?.disabled).toBe(true);
    expect(find('alert').some(el => el.props.message?.includes('PK-11（已挂起）'))).toBe(true);
    await choose(second);
    expect(button('生成装箱计划')?.disabled).toBe(false);
    expect(find('alert').some(el => el.props.message?.includes('PK-11'))).toBe(false);
  });

  it('老选择的迟到计划不能覆盖新选择，来源已撤销可重新分箱', async () => {
    let finish!: (data: unknown) => void;
    api.page.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ data: { list: [{ ...plan, documentId: second, documentNumber: next.number, status: 'CANCELLED' }], total: 1 } });
    const { choose, button, find } = await chooseSource();
    await choose(first);
    expect(button('生成装箱计划')?.disabled).toBe(true);
    await choose(second);
    finish({ data: { list: [plan], total: 1 } });
    await settle();
    expect(button('生成装箱计划')?.disabled).toBe(false);
    expect(find('alert').some(el => el.props.message?.includes('PK-11'))).toBe(false);
  });

  it('无装箱状态权时不查询历史计划，不额外阻断已获授权的新建', async () => {
    access.denied.add('stockPacking.status');
    const { choose, button } = await chooseSource();
    await choose(first);
    expect(stock.detail).toHaveBeenCalledWith(first);
    expect(api.page).not.toHaveBeenCalled();
    expect(button('生成装箱计划')?.disabled).toBe(false);
  });

  it('保存唛头后保持稽查页签、箱贴和未提交单件码，二次保存沿用回读版本', async () => {
    const { root, find, boxCode, button } = await packing();
    await click(root, 'BOX-001');
    const label = () => find('input').find(el => el.props.maxlength === 200)!.props;
    const piece = () => find('input').find(el => el.props.placeholder === '扫描单件码后按回车装箱')!.props;
    piece()['onUpdate:value']('ITEM-001');
    for (const [version, next, mark] of [[0, 3, '甲'], [3, 7, '乙']] as const) {
      label()['onUpdate:value'](mark);
      await settle();
      api.update.mockResolvedValueOnce({ data: '1' });
      api.detail.mockResolvedValueOnce({ data: {
        id: '1', version: next, mark, kind: 'sale', status: 'DRAFT',
        boxes: [{ id: first, boxCode: 'BOX-001', boxStatus: 'OPEN', quantity: 2 }, { id: second, boxCode: 'BOX-002', boxStatus: 'SEALED', quantity: 3 }],
      } });
      await click(root, '保存');
      expect(api.update).toHaveBeenLastCalledWith(expect.objectContaining({ id: '1', version, mark }));
      expect(find('tabs')[0].props['active-key']).toBe('items');
      expect(boxCode()).toBe('BOX-001');
      expect(piece().value).toBe('ITEM-001');
      expect(button('保存')?.disabled).toBe(true);
      expect(api.action).not.toHaveBeenCalled();
    }
  });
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
    referenceGet.mockClear();
    const { button, table, boxCode } = await packing();
    expect(button('进入扫码与稽查')).toBeUndefined();
    expect(table().rowSelection).toBeUndefined();
    expect(table().columns.some((column: { dataIndex: string }) => column.dataIndex === 'boxCode')).toBe(false);
    expect(boxCode()).toBeUndefined();
    expect(referenceGet).not.toHaveBeenCalled();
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
  it.each([true, false])('来料发货来源只在首次提交时携带，保存后按修改权继续编辑或只读 %s', async (writable) => {
    if (!writable) access.denied.add('stock:incoming:update');
    const source = { id: first, kind: 'RECEIPT' as const, number: '原来料收货单', status: 'POSTED' as const, version: 4 };
    const doc = { id: second, kind: 'SHIPMENT', number: '来料发货单', status: 'DRAFT', date: '2026-12-30', version: 7, quantity: '2', sourceId: first };
    const { root, view, find, button } = mountGrid(Incoming);
    incoming.ship.mockReset().mockResolvedValue({ data: second });
    incoming.update.mockReset().mockResolvedValue({ data: second });
    incoming.queryDetail.mockReset().mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: doc });
    await (view as unknown as InstanceType<typeof Incoming>).showModal(source, 'ship');
    await settle();
    find('decimal')[0].props['onUpdate:value']('2');
    await settle();
    await click(root, '保存草稿');
    expect(incoming.ship).toHaveBeenCalledWith(expect.objectContaining({ sourceId: first, sourceVersion: 4, quantity: '2' }));
    expect(find('panel')[0].props.draft).toMatchObject(doc);
    expect(find('panel')[0].props.dirty).toBe(false);
    expect(find('alert')).toHaveLength(0);
    if (!writable) {
      expect(button('保存草稿')).toBeUndefined();
      expect(find('decimal')).toHaveLength(0);
      return;
    }
    find('decimal')[0].props['onUpdate:value']('3');
    await settle();
    incoming.queryDetail.mockResolvedValueOnce({ data: { ...doc, version: 9, quantity: '3' } });
    await click(root, '保存草稿');
    expect(incoming.ship).toHaveBeenCalledOnce();
    expect(incoming.update).toHaveBeenCalledWith({ id: second, version: 7, quantity: '3' });
    expect(find('panel')[0].props.draft.version).toBe(9);
  });
  it.each(['cutIn', 'semiIn'] as const)('%s 按工票关联逆序回执，保存后切换草稿保护修改并只更新当前单据', async (kind) => {
    const post = api[`${kind}Batch`];
    api.warehouses.mockResolvedValue({ data: [{ warehouseId: '90', warehouseName: '收货仓' }] });
    api.tickets.mockResolvedValue({ data: [first, second].map((id, index) => ({ id, version: index, number: '工票-' + index, quantity: '10' })) });
    const { root, view, button, find, table } = mountGrid(Pieces);
    await view.showModal(undefined, kind, undefined, undefined, true);
    await settle();
    find('select').find(el => el.props.placeholder === '选择业务仓')!.props['onUpdate:value']('90');
    for (const id of [first, second]) {
      find('select').find(el => el.props.onSelect)!.props.onSelect(id);
      await settle();
    }
    for (const [index, input] of find('input').filter(el => el.props.placeholder === '扫描或填写箱码').entries()) {
      input.props['onUpdate:value']('BOX-' + index);
    }
    table().customRow(table().dataSource[1]).onClick({ detail: 1 });
    await settle();
    const firstDoc = { id: '9001', kind, status: 'DRAFT', version: 2, ticketId: first, quantity: 10, number: 'IN001' };
    const secondDoc = { ...firstDoc, id: '9002', ticketId: second, quantity: 9, version: 4, number: 'IN002' };
    post.mockResolvedValueOnce({ data: [secondDoc.id, firstDoc.id] });
    api.detail.mockImplementation(async (id: string) => ({ data: id === firstDoc.id ? firstDoc : secondDoc }));
    access.confirm.mockImplementationOnce(({ onOk }) => onOk());
    await click(root, '保存');
    expect(post).toHaveBeenCalledOnce();
    expect(table().dataSource.map((row: { id: string }) => row.id)).toEqual([firstDoc.id, secondDoc.id]);
    expect(button('保存')?.disabled).toBe(true);
    const quantity = () => find('input-number').find(el => el.props.placeholder === '输入整数件数')!.props;
    expect(quantity().value).toBe(9);
    quantity()['onUpdate:value'](8);
    await settle();
    const firstRow = () => table().customRow(table().dataSource[0], 0).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    firstRow();
    await settle();
    expect(access.warning).toHaveBeenCalledWith(expect.stringContaining('请先保存当前工票'));
    api.update.mockResolvedValueOnce({ data: secondDoc.id });
    api.detail.mockResolvedValueOnce({ data: { ...secondDoc, quantity: 8, version: 6 } });
    await click(root, '保存');
    expect(api.update).toHaveBeenLastCalledWith({ id: secondDoc.id, version: 4, quantity: 8 }, {});
    expect(table().dataSource[1].quantity).toBe(8);
    firstRow();
    await settle();
    expect(quantity().value).toBe(10);
    expect(post).toHaveBeenCalledOnce();
  });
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
