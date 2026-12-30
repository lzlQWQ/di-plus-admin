import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Picker from '../../requisition-picker.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), saved: vi.fn(), showModal: vi.fn(), append: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({}) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: () => true, canEditField: () => true, canViewField: () => true }),
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { success: vi.fn(), warning: vi.fn() },
}));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('supplier') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup: (_, { attrs, slots }) => () => h('panel', attrs, [...(slots.default?.() || []), ...(slots.footer?.({ close: vi.fn() }) || [])]),
  }),
}));
vi.mock('/@/components/business/srm/supplier-picker.vue', () => ({
  default: defineComponent({
    setup(_, { expose, attrs }) {
      expose({ showModal: api.showModal });
      return () => h('candidates', attrs);
    },
  }),
}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('quantity') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
const TestTable = defineComponent({
  setup: (_, { attrs, slots }) => () => {
    const columns = attrs.columns as object[];
    return h('table', attrs, [
      ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
      ...(attrs.dataSource as object[]).map((record) => h('tr', columns.map((column) => h('td', slots.bodyCell?.({ column, record }))))),
    ]);
  },
});

let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.clearAllMocks();
});

async function openSplit(srm = false, pickAll = true, responseId = '70', fixed = true) {
  const root = node('root');
  const lines = ['1', '2', '3'].map((id) => ({ id, quantity: '8', itemId: '10', itemCode: 'MAT', spec: '幅宽' + id, purchasedQuantity: id === '3' ? '8' : '1.5' }));
  api.get.mockImplementation(async (url: string) => ({
    data: url.endsWith('/selection/status') ? srm : { id: responseId, orderNo: 'RQ', version: 4, status: 'APPROVED', lines },
  }));
  const app = renderer.createApp(Picker, { kind: 'fabricPurchase', draft: {}, creating: true, onSaved: api.saved, onAppend: api.append });
  app.component('a-table', TestTable);
  for (const name of ['a-select', 'a-alert', 'a-space', 'a-radio-group', 'a-radio-button', 'a-button'])
    app.component(name, container(name));
  const instance = app.mount(root) as unknown as { open: (id?: string) => void };
  unmount = () => app.unmount();
  const find = (type: string, index = 0) => all(root).filter((n) => n.type === type)[index].props;
  instance.open(fixed ? '70' : undefined);
  await settle();
  const header = () => all(root).find((n) => n.type === 'header' && n.props.field === 'spec')!.props;
  if (!fixed || responseId !== '70') return { root, find, header };
  find('a-radio-group')['onUpdate:value'](true);
  await settle();
  expect(all(root).filter((n) => n.type === 'quantity')).toHaveLength(2);
  expect(find('quantity').value).toBe('6.5');
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
  if (!pickAll) return { root, find, header };
  find('table')['row-selection'].onChange(['1', '2']);
  await settle();
  expect(content(root)).toContain('还有 2 条');
  if (srm) return { root, find, header };
  find('supplier').onPick({ id: '41', name: '甲' });
  await settle();
  await click(root, '应用到勾选行');
  return { root, find, header };
}

describe('按供应商拆单窗口', () => {
  it('非固定来源选申购单，远程候选变动后仍显示详情返回的申购单号', async () => {
    const id = '2138130485476327425';
    const { find } = await openSplit(false, false, id, false);
    expect(find('a-select').options).toEqual([]);
    await find('a-select').onSelect(id);
    await settle();
    expect(find('a-select').options).toEqual([{ value: id, label: 'RQ' }]);
    expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
  });
  it('迟到或错单的详情不可勾选和转单', async () => {
    const { root, find } = await openSplit(false, false, '71');
    expect(find('table').dataSource).toEqual([]);
    expect(find('a-alert').message).toContain('重新选择');
    find('table')['row-selection'].onChange(['1', '2']);
    await settle();
    expect(content(root)).toContain('生成采购草稿（0）');
    expect(api.append).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });
  it('手动改供方须提示未保存，但不会自动勾选，改回原值后也不误报', async () => {
    const { find } = await openSplit(false, false);
    expect(find('panel').dirty).toBe(false);
    find('supplier', 1).onPick({ id: '31', name: '乙' });
    await settle();
    expect(find('panel').dirty).toBe(true);
    expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
    find('supplier', 1).onPick(undefined);
    await settle();
    expect(find('panel').dirty).toBe(false);
  });
  it('打开不预勾，填数量和改供方不会代替用户选择；只为筛选内勾选行统一选商并占量', async () => {
    const { root, find, header } = await openSplit(false, false);
    find('quantity')['onUpdate:value']('2.01');
    find('supplier', 1).onPick({ id: '31', name: '乙' });
    await settle();
    expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
    expect(content(root)).toContain('保存 0 张采购草稿（0 行）');
    find('table')['row-selection'].onChange(['1', '2']);
    header().onFilter('幅宽2');
    await settle();
    expect(find('table')['row-selection'].selectedRowKeys).toEqual(['2']);
    find('table')['row-selection'].onChange(['1', '2']);
    find('supplier').onPick({ id: '41', name: '甲' });
    await settle();
    await click(root, '应用到勾选行');
    await click(root, '清除筛选与排序');
    expect(find('table')['row-selection'].selectedRowKeys).toEqual(['2']);
    expect(find('supplier', 1).value).toBe('31');
    expect(find('quantity').value).toBe('2.01');
    api.post.mockResolvedValueOnce({ data: ['1001'] });
    await click(root, '保存 1 张采购草稿（1 行）');
    expect(api.post).toHaveBeenCalledWith('/admin/order/fabric-requisition/purchases', {
      id: '70', version: 4, lines: [{ id: '2', partyId: '41', quantity: '6.5', purchasedQuantity: '1.5' }],
    });
  });
  it('仅将筛选后的勾选行带入采购编辑器，清除筛选不重新勾选', async () => {
    const { root, find, header } = await openSplit();
    find('a-radio-group')['onUpdate:value'](false);
    header().onFilter('幅宽1');
    await settle();
    expect(find('table')['row-selection'].selectedRowKeys).toEqual(['1']);
    await click(root, '清除筛选与排序');
    await click(root, '生成采购草稿（1）');
    expect(api.append).toHaveBeenCalledWith(expect.objectContaining({ lines: [expect.objectContaining({ requisitionLineId: '1' })] }));
    expect(api.post).not.toHaveBeenCalled();
  });
  it('选商弹窗打开后筛掉一行，不把上一组交集的凭证套给现有行', async () => {
    const { root, find, header } = await openSplit(true);
    await click(root, '按勾选行交集选商');
    header().onFilter('幅宽2');
    await settle();
    find('candidates').onSelect({
      archiveId: '31', name: '乙', stamp: 'all',
      lines: [1, 2].map((lineNo) => ({ lineNo, itemId: '10', state: 'FORMAL', stamp: 'line' })),
    });
    await settle();
    expect(find('table')['row-selection'].selectedRowKeys).toEqual(['2']);
    expect(find('table').dataSource[0].partyId).toBeUndefined();
    expect(api.post).not.toHaveBeenCalled();
  });
  it('候选交集还在加载时选择范围改变，迟到的结果不能带入任何行', async () => {
    const { root, find, header } = await openSplit(true);
    find('a-radio-group')['onUpdate:value'](false);
    await settle();
    let finish!: (value: object) => void;
    api.post.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pending = click(root, '生成采购草稿（2）');
    header().onFilter('幅宽1');
    await settle();
    finish({ data: { enabled: true, candidates: [{}] } });
    await pending;
    expect(api.append).not.toHaveBeenCalled();
    expect(find('panel').open).toBe(true);
    expect(find('table')['row-selection'].selectedRowKeys).toEqual(['1']);
  });

  it('单张转单无交集时原地切换拆单，保留已勾选来源和本次采购量，不写采购单', async () => {
    const { root, find } = await openSplit(true);
    find('a-radio-group')['onUpdate:value'](false);
    find('quantity')['onUpdate:value']('2.07');
    await settle();
    api.post.mockResolvedValueOnce({ data: { enabled: true, candidates: [], conflicts: ['第 2 行没有共同可选供方'] } });
    await click(root, '生成采购草稿（2）');
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith('/admin/srm/selection/previews', { scene: 'PURCHASE', itemIds: ['10', '10'] });
    expect(find('a-radio-group').value).toBe(true);
    expect(find('quantity').value).toBe('2.07');
    expect(content(root)).toContain('按勾选行交集选商');
    expect(api.saved).not.toHaveBeenCalled();
  });
  it('按勾选交集选择时保留同料不同来源行，提交各自的单行版本和低等级确认', async () => {
    const { root, find } = await openSplit(true);
    expect(all(root).some(n => n.type === 'supplier')).toBe(false);
    await click(root, '按勾选行交集选商');
    expect(api.showModal).toHaveBeenCalledWith({ scene: 'PURCHASE', itemIds: '10,10', canConfirm: true, canReason: true });
    find('candidates').onSelect({
      archiveId: '31', name: '乙', grade: 'C', warning: true, confirmed: true, stamp: 'all',
      lines: [1, 2].map(lineNo => ({ lineNo, itemId: '10', grade: 'C', state: 'FORMAL', stamp: 'line' })),
    });
    await settle();
    api.post.mockResolvedValue({ data: ['1001'] });
    await click(root, '保存 1 张采购草稿（2 行）');
    expect(api.post).toHaveBeenCalledWith('/admin/order/fabric-requisition/purchases', {
      id: '70', version: 4,
      lines: ['1', '2'].map(id => ({ id, partyId: '31', quantity: '6.5', purchasedQuantity: '1.5', selectionStamp: 'line', selectionConfirmed: true })),
    });
  });

  it('扣除已转并过滤用完行，支持统一指定后改动单行供应商和本次数量', async () => {
    const { root, find } = await openSplit();
    expect(find('supplier', 1).value).toBe('41');
    expect(find('supplier', 2).value).toBe('41');
    find('supplier', 2).onPick({ id: '54', name: '乙' });
    find('quantity')['onUpdate:value']('2.00000001');
    await settle();
    api.post.mockResolvedValue({ data: ['1001', '1002'] });
    api.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/selection/status') ? false : { id: '70', orderNo: 'RQ', version: 6, status: 'APPROVED',
        lines: [{ id: '1', quantity: '8', itemId: '10', itemCode: 'MAT', spec: '幅宽1', purchasedQuantity: '3.50000001' }] },
    }));
    await click(root, '保存 2 张采购草稿（2 行）');
    expect(api.post).toHaveBeenCalledWith('/admin/order/fabric-requisition/purchases', {
      id: '70',
      version: 4,
      lines: [
        { id: '1', partyId: '41', quantity: '2.00000001', purchasedQuantity: '1.5' },
        { id: '2', partyId: '54', quantity: '6.5', purchasedQuantity: '1.5' },
      ],
    });
    expect(api.saved).toHaveBeenCalledOnce();
    expect(find('panel').open).toBe(true);
    expect(find('panel').dirty).toBe(false);
    expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
    expect(find('quantity').value).toBe('4.49999999');
    expect(find('a-alert').message).toContain('已保存 2 张');
    find('table')['row-selection'].onChange(['1']);
    await settle();
    await click(root, '应用到勾选行');
    api.post.mockResolvedValueOnce({ data: ['1003'] });
    await click(root, '保存 1 张采购草稿（1 行）');
    expect(api.post).toHaveBeenLastCalledWith('/admin/order/fabric-requisition/purchases', {
      id: '70', version: 6, lines: [{ id: '1', partyId: '41', quantity: '4.49999999', purchasedQuantity: '3.50000001' }],
    });
    expect(find('panel').open).toBe(true);
    expect(find('a-alert').message).toContain('已保存');
    expect(find('a-alert').message).toContain('未能核对');
    expect(api.saved).toHaveBeenCalledTimes(2);
  });

  it('保存筛选命中行后保留其他行未提交的本次数量，新增的草稿不重复占用', async () => {
    const { root, find, header } = await openSplit();
    find('quantity')['onUpdate:value']('1.7');
    header().onFilter('幅宽2');
    await settle();
    const lines = ['1', '2'].map(id => ({
      id, itemId: '10', itemCode: 'MAT', spec: '幅宽' + id, quantity: '8', purchasedQuantity: id === '2' ? '8' : '1.5',
    }));
    api.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/selection/status') ? false : { id: '70', orderNo: 'RQ', version: 5, status: 'APPROVED', lines },
    }));
    api.post.mockResolvedValueOnce({ data: ['1002'] });
    await click(root, '保存 1 张采购草稿（1 行）');
    expect(find('table').dataSource).toEqual([]);
    expect(find('panel').dirty).toBe(true);
    await click(root, '清除筛选与排序');
    expect(find('quantity').value).toBe('1.7');
    expect(find('supplier', 1).value).toBe('41');
    expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
    expect(api.post).toHaveBeenCalledOnce();
  });

  it('保存拆单后未手改的供应商采用最新建议，撤权时清空行和批量选择', async () => {
    const { root, find } = await openSplit(false, false);
    find('table')['row-selection'].onChange(['2']);
    find('supplier').onPick({ id: '41', name: '甲' });
    await settle();
    await click(root, '应用到勾选行');
    api.post.mockResolvedValueOnce({ data: ['1002'] });
    api.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/selection/status') ? false : {
        id: '70', orderNo: 'RQ', version: 5, status: 'APPROVED',
        lines: [{ id: '1', itemId: '10', itemCode: 'MAT', quantity: '8', purchasedQuantity: '1.5', suggestedSupplierId: '72', suggestedSupplierName: '丙' }],
      },
    }));
    await click(root, '保存 1 张采购草稿（1 行）');
    expect(find('supplier', 1).value).toBe('72');
    expect(find('panel').dirty).toBe(false);
    find('table')['row-selection'].onChange(['1']);
    await settle();
    api.post.mockRejectedValueOnce({ response: { status: 403 } });
    await click(root, '保存 1 张采购草稿（1 行）');
    expect(find('panel').open).toBe(true);
    expect(find('table').dataSource).toEqual([]);
    expect(find('supplier').value).toBeUndefined();
    expect(find('a-alert').message).toContain('权限已变化');
    expect(api.saved).toHaveBeenCalledOnce();
  });

  it('双击和网络未知结果不能重复提交', async () => {
    const { root, find } = await openSplit();
    api.post.mockRejectedValue(new Error('timeout'));
    const save = all(root).find((item) => item.type === 'a-button' && content(item).includes('保存'))!.props;
    await Promise.all([save.onClick(), save.onClick()]);
    await settle();
    expect(find('a-alert').message).toContain('未能确认保存结果');
    expect(save.disabled).toBe(true);
    await save.onClick();
    expect(api.post).toHaveBeenCalledOnce();
    expect(api.saved).not.toHaveBeenCalled();
  });
});
