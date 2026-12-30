import { beforeEach, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Order } from '/@/api/business/order/order-api';
import type { PricingSource } from '/@/api/business/material/pricing/pricing-model';
import PricingImportBrowser from '../components/pricing-import-browser.vue';
import { orderIssue, selectedPrices, sourceLines } from '../components/pricing-import';
vi.mock('/@/components/business/design/reference-fields', () => import('./reference-fixture'));
const hidden = reactive(new Set<string>());

const mock = vi.hoisted(() => ({
  page: vi.fn(),
  detail: vi.fn(),
  previewImports: vi.fn(),
  importPrices: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  captureError: vi.fn(),
  authorized: true,
  current: true,
}));
vi.mock('/@/api/business/order/order-api', () => ({
  orderApi: () => mock,
  workflow: () => ({ statusNames: { APPROVED: '已审核', FINANCED: '已财审', CLOSED: '已结案' } }),
}));
vi.mock('/@/api/business/material/pricing/pricing-api', () => ({ materialPricingApi: mock }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: () => mock.authorized,
    canViewField: (resource: string, key: string) => !hidden.has(resource + '.' + key),
    canEditField: () => true,
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => mock.current, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: mock }));
vi.mock('ant-design-vue', () => ({ message: mock, theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('@ant-design/icons-vue', () => ({ ReloadOutlined: () => null, SearchOutlined: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', async () => ({
  default: (await import('/@/test-utils/reference-layout')).recordTable('grid'),
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('supplier') }));

const head: Order = {
  id: '990071992547409931',
  orderNo: 'YD123',
  version: 0,
  partyId: '001',
  partyName: '原单供应商',
  status: 'APPROVED',
  currencyId: '01',
  currencyName: '人民币',
};
const detail: Order = {
  ...head,
  lines: [
    { id: '900719925474099312', itemId: '10', itemCode: 'A', unitName: '米', price: '0.00000000' },
    { id: '900719925474099313', itemId: '20', itemCode: 'B', unitName: '条', price: '12.00000001' },
    { id: '900719925474099314', itemId: '30', itemCode: 'C', unitName: '件' },
  ],
};

beforeEach(() => {
  hidden.clear();
  vi.resetAllMocks();
  mock.authorized = mock.current = true;
  mock.page.mockResolvedValue({ data: { list: [head], total: 1 } });
  mock.detail.mockResolvedValue({ data: detail });
});

async function mount(kind: PricingSource = 'FABRIC_PURCHASE') {
  const onSaved = vi.fn();
  const app = renderer.createApp(PricingImportBrowser, { sources: [{ value: kind, label: kind }], onSaved });
  for (const tag of [
    'modal',
    'form',
    'form-item',
    'alert',
    'date-picker',
    'spin',
    'space',
    'button',
    'input',
    'textarea',
    'checkbox',
    'pagination',
    'tag',
    'select',
  ]) {
    app.component('a-' + tag, container(tag));
  }
  const root = node('root');
  app.mount(root);
  await settle();
  const props = (tag: string) => all(root).find((el) => el.type === tag)!.props;
  const button = (label: string) => all(root).find((el) => el.type === 'button' && content(el).trim().includes(label))!.props;
  const rows = () => props('grid')['data-source'];
  const selection = () => props('grid')['row-selection'];
  const pick = async (index: number, selected = true) => {
    selection().onSelect(rows()[index], selected);
    await settle();
  };
  const openLines = async () => {
    await pick(0);
    await click(root, '查看明细（1 张）');
  };
  return { app, root, onSaved, props, button, rows, selection, pick, openLines };
}

it.each([
  ['FABRIC_PURCHASE', 'fabricPurchase', 'materialItem'],
  ['ACCESSORY_PURCHASE', 'accessoryPurchase', 'materialAccessory'],
  ['FABRIC_REQUISITION', 'fabricRequisition', 'materialItem'],
  ['ACCESSORY_REQUISITION', 'accessoryRequisition', 'materialAccessory'],
] as const)('%s 引价按单头与物料真实主键展示，撤回供应商权限后移除对应扩展', async (kind, source, material) => {
  const { app, props, rows, openLines } = await mount(kind);
  const column = (key: string) => props('grid').columns.find((c: { dataIndex: string }) => c.dataIndex === 'reference-' + key);
  try {
    expect(column('order').headerQuery).toBe('resize');
    expect(column('order').companyDisplay(rows()[0])).toBe(source + '/' + head.id);
    expect(column('supplier').companyDisplay(rows()[0])).toBe('partnerSupplier/001');
    await openLines();
    expect(column('order').companyDisplay(rows()[1])).toBe(source + '/' + head.id);
    expect(column(material).headerValue(rows()[1])).toBe(material + '/20');
    expect(column('currency').companyDisplay(rows()[1])).toBe('basicCurrency/01');
    hidden.add('partnerSupplier.name');
    await settle();
    expect(column('supplier')).toBeUndefined();
  } finally {
    app.unmount();
  }
});

it('生产订单 BOM 按真实面辅料类别分列，不推断未知类别或把客户当作原单供应商', async () => {
  const productionBom = [true, false, undefined].map((accessoryFlag, i) => ({
    id: String(100 + i), materialId: '20', materialName: '同名物料', accessoryFlag, price: '7', unitName: '米',
  }));
  mock.detail.mockResolvedValue({ data: { ...head, productionBom } });
  const { app, props, rows, openLines } = await mount('PRODUCTION_ORDER');
  const column = (key: string) => props('grid').columns.find((c: { dataIndex: string }) => c.dataIndex === 'reference-' + key);
  try {
    expect(column('supplier')).toBeUndefined();
    await openLines();
    expect(column('order').companyDisplay(rows()[1])).toBe('productionOrder/' + head.id);
    expect(column('supplier')).toBeUndefined();
    expect(rows().map(column('materialItem').companyDisplay)).toEqual(['—', 'materialItem/20', '—']);
    expect(rows().map(column('materialAccessory').companyDisplay)).toEqual(['materialAccessory/20', '—', '—']);
    hidden.add('productionOrderBom.accessoryFlag');
    await settle();
    expect(column('materialItem')).toBeUndefined();
    expect(column('materialAccessory')).toBeUndefined();
  } finally {
    app.unmount();
  }
});

it('先选原单再勾明细，核价后必须明确确认，单价和未选行均不提交', async () => {
  const { app, root, props, rows, selection, pick, openLines, button, onSaved } = await mount();
  try {
    expect(button('查看明细').disabled).toBe(true);
    await openLines();
    expect(props('supplier').value).toBe('001');
    expect(button('核对报价').disabled).toBe(true);
    expect(selection().getCheckboxProps(rows()[0]).disabled).toBe(false);
    expect(selection().getCheckboxProps(rows()[2]).disabled).toBe(true);
    await pick(2);
    await pick(1);
    mock.previewImports.mockResolvedValue({ data: ['ADD'] });
    await click(root, '核对报价（1 行）');
    const input = mock.previewImports.mock.calls[0][0];
    expect(input).toEqual({
      kind: 'FABRIC_PURCHASE',
      orderNos: ['YD123'],
      supplierId: '001',
      validFrom: expect.any(String),
      rows: [{ orderId: head.id, lineId: detail.lines![1].id, version: 0 }],
    });
    expect(mock.importPrices).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(1);
    props('grid').onLocalRows([]);
    await settle();
    expect(button('确认生成').disabled).toBe(true);
    props('grid').onLocalRows(rows());
    await settle();
    mock.importPrices.mockResolvedValue({ data: 1 });
    const submit = button('确认生成').onClick;
    await Promise.all([submit(), submit()]);
    expect(mock.importPrices).toHaveBeenCalledExactlyOnceWith(input);
    expect(onSaved).toHaveBeenCalledOnce();
    await settle();
    expect(content(root)).toContain('已新增 1 条报价草稿');
    expect(content(root)).not.toContain('确认生成');
    expect(rows()).toHaveLength(1);
    await submit();
    expect(mock.importPrices).toHaveBeenCalledTimes(1);
    await click(root, '返回勾选');
    expect(content(root)).toContain('核对报价');
  } finally {
    app.unmount();
  }
});

it('跨页选单拒绝不同供应商，返回补选仅保留同版本有效明细', async () => {
  const { app, root, props, rows, selection, pick, button } = await mount();
  try {
    await pick(0);
    const second = { ...head, orderNo: 'YD124', id: '92' };
    const other = { ...head, orderNo: 'YD125', id: '93', partyId: '002' };
    mock.page.mockResolvedValueOnce({ data: { list: [second, other], total: 20 } });
    props('pagination').onChange(2, props('pagination')['page-size']);
    await settle();
    expect(selection().getCheckboxProps(rows()[1]).disabled).toBe(true);
    await pick(1);
    expect(selection().selectedRowKeys).toEqual([head.id]);
    await pick(0);
    const another = { ...second, lines: [{ ...detail.lines![0], id: '99' }] };
    mock.detail.mockResolvedValueOnce({ data: detail }).mockResolvedValueOnce({ data: another });
    await click(root, '查看明细（2 张）');
    await pick(0);
    await pick(3);
    await click(root, '返回选单');
    await pick(0, false);
    await click(root, '查看明细（1 张）');
    expect(selection().selectedRowKeys).toEqual([detail.lines![0].id]);
    expect(button('核对报价').disabled).toBe(false);
    await click(root, '返回选单');
    await click(root, '清空已选');
    expect(selection().selectedRowKeys).toEqual([]);
  } finally {
    app.unmount();
  }
});

it('冲突不能生成，返回调整后保持勾选，撤权或切换会话不能复用核对结果', async () => {
  const { app, root, pick, openLines, button, selection } = await mount();
  try {
    await openLines();
    await pick(0);
    await pick(1);
    mock.previewImports.mockResolvedValueOnce({ data: ['ADD', 'CONFLICT'] });
    await click(root, '核对报价（2 行）');
    expect(button('确认生成').disabled).toBe(true);
    await button('确认生成').onClick();
    expect(mock.importPrices).not.toHaveBeenCalled();
    await click(root, '返回勾选');
    expect(selection().selectedRowKeys).toHaveLength(2);
    await pick(1, false);
    mock.previewImports.mockResolvedValueOnce({ data: ['ADD'] });
    await click(root, '核对报价（1 行）');
    mock.authorized = false;
    await button('确认生成').onClick();
    mock.authorized = true;
    mock.current = false;
    await button('确认生成').onClick();
    expect(mock.importPrices).not.toHaveBeenCalled();
  } finally {
    app.unmount();
  }
});

it('粘贴单号精确定位，遇到未命中或同名片段不扩大范围，详情版本变化不能进入核价', async () => {
  const { app, root, props, button, rows } = await mount();
  try {
    await click(root, '粘贴单号');
    props('textarea')['onUpdate:value']('YD123\nYD124');
    await settle();
    mock.page
      .mockResolvedValueOnce({ data: { list: [head], total: 1 } })
      .mockResolvedValueOnce({ data: { list: [{ ...head, orderNo: 'YD1240' }], total: 1 } });
    await click(root, '查找并勾选');
    expect(button('查看明细').disabled).toBe(true);
    expect(props('alert').message).toContain('YD124');
    props('textarea')['onUpdate:value']('YD123');
    await settle();
    mock.page.mockResolvedValueOnce({ data: { list: [{ ...head, orderNo: 'YD1230' }], total: 1000 } });
    await click(root, '查找并勾选');
    expect(mock.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 2, headerFilters: [{ field: 'orderNo', value: 'YD123' }] }));
    expect(rows()).toEqual([head]);
    mock.detail.mockResolvedValueOnce({ data: { ...detail, version: 1 } });
    await click(root, '查看明细（1 张）');
    expect(props('alert').message).toContain('原单已变化');
    expect(mock.previewImports).not.toHaveBeenCalled();
    expect(mock.importPrices).not.toHaveBeenCalled();
  } finally {
    app.unmount();
  }
});

it('同价已存在不重复写入，提交失败后重新核对，不自动重发', async () => {
  const { app, root, button, openLines, pick, props } = await mount();
  try {
    await openLines();
    await pick(0);
    mock.previewImports.mockResolvedValueOnce({ data: ['EXISTS'] }).mockResolvedValueOnce({ data: ['ADD'] });
    await click(root, '核对报价（1 行）');
    expect(button('报价已存在').disabled).toBe(true);
    await click(root, '返回勾选');
    await click(root, '核对报价（1 行）');
    mock.importPrices.mockRejectedValueOnce(new Error('timeout'));
    await click(root, '确认生成 1 条草稿');
    expect(mock.importPrices).toHaveBeenCalledOnce();
    expect(mock.captureError).toHaveBeenCalledOnce();
    expect(props('alert').message).toContain('请核对已有草稿');
    expect(button('核对报价').disabled).toBe(false);
  } finally {
    app.unmount();
  }
});

it('五类来源独立限制原单状态与供应商，生产订单客户不作供应商，BOM 色号与授权列正确', () => {
  for (const kind of ['FABRIC_PURCHASE', 'ACCESSORY_PURCHASE', 'FABRIC_REQUISITION', 'ACCESSORY_REQUISITION'] as PricingSource[]) {
    expect(orderIssue(head, kind, '002')).toContain('供应商');
    expect(orderIssue({ ...head, status: 'DRAFT' }, kind)).toBeTruthy();
    expect(orderIssue({ ...head, partyId: undefined }, kind) === '').toBe(kind.endsWith('REQUISITION'));
  }
  expect(orderIssue(head, 'PRODUCTION_ORDER', '002')).toBe('');
  const productionBom = [
    { id: '1', materialId: '2', materialCode: '未授权编码', materialName: '棉', unitName: '码', price: '0', colorNumber: '蓝（002）' },
  ];
  const [row] = sourceLines({ ...head, productionBom }, 'PRODUCTION_ORDER', (key) => key === 'materialName');
  expect(row).toMatchObject({ code: undefined, name: '棉', color: '002', issue: '' });
});

it('超过 100 行原单可明确选择末行，空选、重复选或一次超过上限都不能生成请求', () => {
  const lines = Array.from({ length: 101 }, (_, i) => ({ ...detail.lines![0], id: 'L' + i }));
  const rows = sourceLines({ ...head, lines }, 'FABRIC_PURCHASE', () => true);
  const prepare = (selected: typeof rows) => selectedPrices('FABRIC_PURCHASE', '001', '2026-12-30', selected);
  expect(prepare([])).toBeUndefined();
  expect(prepare([rows[0], rows[0]])).toBeUndefined();
  expect(prepare(rows)).toBeUndefined();
  expect(prepare(rows.slice(1))?.rows).toHaveLength(100);
  expect(prepare([rows[100]])?.rows).toEqual([{ orderId: head.id, lineId: 'L100', version: 0 }]);
});
