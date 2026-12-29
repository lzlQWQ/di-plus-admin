import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, inject, ref, ssrContextKey } from 'vue';
import { sheetKey } from '/@/components/business/design/row-columns';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import Form from '../form.vue';
import { amounts, costSummary, deliveryTotals, numberIssue, useSalesAccess, quotaIds } from '../access';
import { salesApi } from '/@/api/business/sales/order/order-api';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  getDownload: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  warning: vi.fn(),
  allocate: vi.fn(),
  confirm: vi.fn(),

  denied: new Set<string>(),
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({
  message: { warning: api.warning, success: vi.fn(), info: vi.fn() },
  Modal: { confirm: api.confirm },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (permission: string) => !api.denied.has(permission),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has('write:' + resource + '.' + key),
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: {
      schema: {},
      values: { value: {} },
      shown: () => true,
      reset: vi.fn(),
      queue: vi.fn(),
      actionConfig: () => undefined,
      rowFields: {
        value: [
          { field: { code: 'sales_note', anchor: 'rows.lines', name: '配货说明', kind: 'TEXT', active: true }, edit: true, create: true },
          { field: { code: 'sales_private', anchor: 'rows.lines', name: '私有信息', kind: 'TEXT', active: true }, edit: false, create: false },
        ],
      },
    },
    ready: { value: true },
    problem: { value: '' },
    dirty: { value: false },
    load: vi.fn(),
    validate: () => true,
    attach: (value: object) => value,
  }),
}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({
  default: defineComponent({
    setup() {
      const sheet = inject(sheetKey)!;
      return () => h('row-settings', { current: sheet.current(), writable: sheet.writable('lines') });
    },
  }),
}));
const hasQuery = ref(false);
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ hasQuery });
      return () => {
        const columns = attrs.columns as object[];
        const rows = (attrs.dataSource ?? attrs['data-source']) as object[];
        return h(
          'table',
          attrs,
          rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column })))
        );
      };
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: vi.fn() })] : []),
  }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('field', attrs),
  }),
}));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('section', {}, slots.default?.()),
  }),
}));
vi.mock('@ant-design/icons-vue', () => ({ DownOutlined: () => null, UpOutlined: () => null, ImportOutlined: () => null, PlusOutlined: () => null }));
function renderVue(sfc: unknown, path: string) {
  const component = sfc as Record<string, unknown>;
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
renderVue(Form, '../form.vue');

const cleanups: (() => void)[] = [];
function mount() {
  const app = renderer.createApp(Form);
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-button',
    'a-modal',
    'a-space',
    'a-tag',
    'a-radio',
    'a-alert',
    'a-empty',
    'a-tabs',
    'a-tab-pane',
    'a-input',
    'a-pagination',
    'a-menu-item',
    'a-form',
    'a-form-item',
    'a-input-number',
    'a-select',
    'a-select-option',
    'a-date-picker',
    'a-descriptions',
    'a-descriptions-item',
    'a-textarea',
  ]) {
    app.component(
      tag,
      defineComponent({
        setup:
          (_, { attrs, slots }) =>
          () =>
            h(tag, attrs, [slots.default?.(), slots.action?.()]),
      })
    );
  }
  const root = node('root');
  const editor = app.mount(root) as InstanceType<typeof Form>;
  cleanups.push(() => app.unmount());
  const panel = () => all(root).find((el) => el.type === 'panel')!.props;
  return { editor, root, panel };
}
beforeEach(() => {
  hasQuery.value = false;
  api.denied.clear();

  vi.clearAllMocks();
});
afterEach(() => {
  cleanups.splice(0).forEach((unmount) => unmount());
});

const id = '9007199254740993123';
vi.mock('/@/components/business/stock/document-permissions', () => ({
  canAllocateSales: () => !api.denied.has('stock:allocate:add'),
  canQuoteSale: () => !api.denied.has('product:customerPrice:quote'),
}));
vi.mock('/@/components/business/stock/components/sale-quote.vue', () => ({ default: container('sale-quote') }));
vi.mock('/@/components/business/stock/form.vue', () => ({
  default: defineComponent({
    setup(_props, { expose }) {
      expose({ open: api.allocate });
      return () => null;
    },
  }),
}));

const base = '/admin/sales/order';
const line = {
  id: '9007199254740993124',
  skuId: '9007199254740993125',
  skuLabel: '春装 M',
  price: '10.2',
  quantity: '2',
  po: '海外',
  available: '2',
  used: '0',
  amount: '20.4',
  rowExtensions: { sales_note: ['快件'], sales_private: ['只读'] },
};
const record = {
  id,
  version: 0,
  status: 'DRAFT',
  date: '2026-12-01',
  dueDate: '2026-12-31',
  customerId: '12',
  customerName: '客户甲',
  number: 'SO-001',
  shop: '直营店',
  lines: [line],
};
describe('销售订单', () => {
  it('销售成本按行舍入，利润允许负数，隐藏原价不暴露利润', () => {
    expect(costSummary([], '100')).toEqual({});
    expect(costSummary([{ costQuantity: '1.2', costPrice: '11' }], '10')).toEqual({ costTotal: '13.2', estimatedProfit: '-3.2' });
    expect(costSummary([{ costQuantity: '1.2' }], '100')).toEqual({});
    const access = useSalesAccess();
    expect(access.write('costItem', true)).toBe(true);
    expect(access.write('estimatedProfit', true)).toBe(false);
    api.denied.add('salesOrder.costPrice');
    expect(access.view('costAmount')).toBe(false);
    expect(access.view('estimatedProfit')).toBe(false);
  });
  it('交付净额排除配货、草稿和已冲销，扣减已过账退货', () => {
    expect(deliveryTotals([
      { kind: 'allocate', status: 'POSTED', quantity: '8' }, { kind: 'sale', status: 'DRAFT', quantity: '4' },
      { kind: 'sale', status: 'POSTED', quantity: '2.1' }, { kind: 'sale', status: 'REVERSED', quantity: '6' },
      { kind: 'salereturn', status: 'POSTED', quantity: '0.2' },
    ])).toEqual({ out: '2.1', returned: '0.2', net: '1.9' });
  });
  it('仅改费用时提交该组授权差异，不提交计算值及销售数量', async () => {
    const { editor, root, panel } = mount();
    const costs = [{ id: '71', costItem: '印花', costQuantity: '4', costPrice: '1', costAmount: '4' }];
    api.getRequest.mockResolvedValueOnce({ data: { ...record, costs } });
    await editor.showModal(id);
    await settle();
    panel().draft.costs[0].costPrice = '2';
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(base, { id, version: 0, costs: [{ id: '71', costPrice: '2' }] }, undefined);
  });
  it('按款审核复核整单审核权，仅提交行主键，财审后不直接反审', async () => {
    const rights = useSalesAccess();
    const submitted = { ...record, status: 'SUBMITTED' };
    expect(rights.mayReview(submitted, 'approveStyle')).toBe(true);
    expect(rights.mayReview(submitted, 'closeLine')).toBe(false);
    expect(rights.allowed(submitted, 'withdraw')).toBe(true);
    expect(rights.allowed({ ...submitted, lines: [{ ...line, styleApproved: 'true' }] }, 'approve')).toBe(false);
    const approved = { ...record, status: 'APPROVED', financeApproved: 'true' };
    expect(rights.allowed(approved, 'finance')).toBe(false);
    expect(rights.allowed(approved, 'unfinance')).toBe(true);
    expect(rights.allowed(approved, 'unapprove')).toBe(false);
    api.denied.add('sales:order:approve');
    expect(rights.mayReview(submitted, 'approveStyle')).toBe(false);
    api.denied.add('salesOrder.lineClosed');
    expect(rights.mayReview(approved, 'closeLine')).toBe(false);
    expect(rights.allowed(approved, 'transfer')).toBe(false);
    await salesApi.review('approveStyle', submitted, [line.id]);
    expect(api.postRequest).toHaveBeenCalledWith(base + '/approveStyle', { id, version: 0, lineIds: [line.id] });
  });
  it('按十进制计算预览，留空单价按零计算，禁止负数及多余精度', () => {
    expect(
      amounts([
        { quantity: '0.1', price: '0.2' },
        { quantity: '1', price: '0' },
      ])
    ).toEqual({ totalQuantity: '1.1', totalAmount: '0.02' });
    expect(amounts([{ quantity: '10', price: '' }])).toEqual({ totalQuantity: '10', totalAmount: '0' });
    expect(numberIssue('0', 'quantity')).toBeTruthy();
    expect(numberIssue('-3', 'price')).toBeTruthy();
    expect(numberIssue('1.000000001', 'price')).toBeTruthy();
    expect(numberIssue('0.00000001', 'quantity')).toBeUndefined();
  });
  it('来源、单头行、操作和计算权限分开，对无价权隐藏金额', () => {
    const rights = useSalesAccess();
    expect(rights.allowed(record, 'approve')).toBe(true);
    expect(rights.allowed(record, 'transfer')).toBe(false);
    expect(rights.write('totalAmount', true)).toBe(false);
    expect(rights.write('number', false)).toBe(false);
    expect(rights.write('used', false)).toBe(false);
    expect(rights.canImportOrder()).toBe(true);
    api.denied.add('productBarcode.barcode');
    expect(rights.canImportOrder()).toBe(false);
    expect(rights.view('skuId')).toBe(true);
    api.denied.add('write:salesOrderCreate.price');
    expect(rights.missing()).not.toContain('price');
    expect(rights.write('price', true)).toBe(false);
    expect(rights.write('price', false)).toBe(true);
    api.denied.add('salesOrder.price');
    expect(rights.view('totalAmount')).toBe(false);
    api.denied.add('customer.name');
    expect(rights.view('customerId')).toBe(false);
    api.denied.add('productItem.sizes');
    expect(rights.view('skuId')).toBe(false);
    expect(rights.allowed(record, 'approve')).toBe(false);
  });
  it('无单价新增权也能录单，复制时不回传价格', async () => {
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record });
    api.denied.add('write:salesOrderCreate.price');
    await editor.showModal(id, true);
    await settle();
    const picker = all(root).find((t) => t.props['aria-label'] === '交货日期')!;
    picker.props['onUpdate:value']('2999-01-01');
    await settle();
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines[0]).not.toHaveProperty('price');
  });
  it('复制只复制可新建字段和动态列，清除主键、状态、已占用和金额', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record });
    api.denied.add('write:salesOrderCreate.shop');
    await editor.showModal(id, true);
    await settle();
    const draft = panel().draft;
    expect(draft.shop).toBeUndefined();
    expect(draft.id).toBeUndefined();
    const copied = { skuId: line.skuId, price: '10.2', quantity: '2', po: '海外', rowExtensions: { sales_note: ['快件'] } };
    expect(draft.lines).toEqual([{ ...copied, skuLabel: line.skuLabel }]);
    const picker = all(root).find((t) => t.props['aria-label'] === '交货日期')!;
    picker.props['onUpdate:value']('2999-01-01');
    await settle();
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(base, { customerId: '12', date: draft.date, dueDate: '2999-01-01', lines: [copied] }, undefined);
  });
  it('已审调量仅发送所选行及版本，缺调价和生产单号权时不显示对应动作', async () => {
    const { editor, root } = mount();
    api.denied.add('sales:order:reprice');
    api.denied.add('productionOrder.orderNo');
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED', version: 3 } });
    await editor.showModal(id);
    await settle();
    expect(content(root)).not.toContain('调价');
    expect(content(root)).not.toContain('关联生产单');
    const button = all(root).find((item) => item.props.onClick && content(item).trim() === '调量')!;
    button.props.onClick({ stopPropagation: vi.fn() });
    await settle();
    all(root).find((item) => item.props['aria-label'] === '新数量')!.props['onUpdate:value']('12');
    await settle();
    await all(root).find((item) => item.type === 'a-modal')!.props.onOk();
    expect(api.putRequest).toHaveBeenCalledWith(base + '/adjust', { id, version: 3, lineId: line.id, quantity: '12' });
  });
  it('调价不回传数量、客户或扩展字段，追溯按原主键访问独立管理端入口', async () => {
    await salesApi.adjust(record, line.id, 'price', '0.00000001');
    expect(api.putRequest).toHaveBeenCalledWith(base + '/adjust', { id, version: 0, lineId: line.id, price: '0.00000001' });
    await salesApi.production(id);
    expect(api.getRequest).toHaveBeenCalledWith(base + '/' + id + '/production');
  });
  it('客户不可见时保留列设置，不提供工作簿的原单主键', async () => {
    const { editor, root } = mount();
    api.denied.add('customer.name');
    api.getRequest.mockResolvedValueOnce({ data: { ...record, customerId: undefined, customerName: undefined } });
    await editor.showModal(id);
    await settle();
    const settings = all(root).find((row) => row.type === 'row-settings')!;
    expect(settings.props.current).not.toHaveProperty('id');
    expect(settings.props.writable).toBe(false);
  });
  it('同规格明细只改第二行动态列，预览不写库，保存按原行键保留未改行和只读列', async () => {
    const { editor, root, panel } = mount();
    const other = { ...line, id: '9007199254740993126' };
    api.getRequest.mockResolvedValueOnce({ data: { ...record, lines: [line, other] } });
    await editor.showModal(id);
    await settle();
    const settings = all(root).find((row) => row.type === 'row-settings')!;
    expect(settings.props.current.id).toBe(id);
    expect(settings.props.current.lines).toBe(panel().draft.lines);
    expect(settings.props.writable).toBe(true);
    settings.props.current.lines[1].rowExtensions = { sales_note: [], sales_private: ['只读'] };
    await settle();
    expect(api.putRequest).not.toHaveBeenCalled();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      base,
      { id, version: 0, lines: [{ id: line.id }, { id: other.id, rowExtensions: { sales_note: [] } }] },
      undefined
    );
  });
  it('草稿修改保留全长行主键和版本号，不回传价格及只读动态字段', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record });
    api.denied.add('write:salesOrder.price');
    await editor.showModal(id);
    await settle();
    panel().draft.lines[0].po = '';
    panel().draft.lines[0].price = '2';
    panel().draft.lines[0].rowExtensions.sales_note = ['自提'];
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith(
      base,
      { id, version: 0, lines: [{ id: line.id, po: null, rowExtensions: { sales_note: ['自提'] } }] },
      undefined
    );
  });
  it('未授权或草稿不能配货，审核单勾选按行带入，余量变化整批拒绝', async () => {
    const target = { ...record, status: 'APPROVED' };
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: target });
    await editor.showModal(id);
    await settle();
    expect(content(root)).not.toContain('保存草稿');
    api.denied.add('stock:allocate:add');
    await editor.transfer(target);
    api.denied.clear();
    await editor.transfer(record);
    expect(api.getRequest).toHaveBeenCalledTimes(1);
    api.getRequest.mockResolvedValueOnce({ data: [line] }).mockResolvedValueOnce({ data: [line] });
    await editor.transfer(target, [line.id, 'other']);
    expect(api.allocate).not.toHaveBeenCalled();
    await editor.transfer(target, [line.id]);
    expect(api.allocate).toHaveBeenCalledWith({ sales: { salesOrderId: id, version: 0, lineIds: [line.id] } });
    expect(quotaIds([line, { id: 'other', available: '0' }], [])).toEqual([line.id]);
  });
  it('未勾选时转配货仅带入筛选命中的可配行，零命中不会转整单', async () => {
    const target = { ...record, status: 'APPROVED', lines: [line, { ...line, id: '21', skuLabel: '夹克 L' }] };
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: target });
    await editor.showModal(id);
    await settle();
    const table = all(root).find((item) => item.type === 'table')!.props;
    const sku = table.columns.find((column: { dataIndex: string }) => column.dataIndex === 'skuId');
    expect(sku.headerValue(target.lines[1])).toBe('夹克 L');
    hasQuery.value = true;
    table.onLocalRows([]);
    await settle();
    await editor.transfer(target);
    expect(api.getRequest).toHaveBeenCalledTimes(1);
    table.onLocalRows([panel().draft.lines[1]]);
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: target.lines });
    await click(root, '转配货');
    expect(api.allocate).toHaveBeenCalledWith({ sales: { salesOrderId: id, version: 0, lineIds: ['21'] } });
  });
  it('销售草稿按原规格、客户、PO 和日期选价，来源变化后拒绝覆盖旧价', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record })
      .mockResolvedValueOnce({ data: [{ id: line.skuId, itemId: '45', color: '白色', size: 'M' }] });
    await editor.showModal(id);
    await settle();
    const table = all(root).find((item) => item.type === 'table')!.props;
    (table.rowSelection || table['row-selection']).onChange([line.id]);
    await settle();
    await click(root, '选用销售价格');
    const quote = all(root).find((item) => item.type === 'sale-quote')!.props;
    expect(quote).toMatchObject({ skuId: line.skuId, itemId: '45', po: line.po, customerId: record.customerId, effectiveDate: record.date });
    panel().draft.lines[0].po = '另一批';
    quote.onApply('8');
    expect(panel().draft.lines[0].price).toBe(line.price);
  });
  it('已审单按款财审只带所选行主键，完成后重载原单', async () => {
    const target = { ...record, status: 'APPROVED', lines: [{ ...line, styleFinanceApproved: 'false' }] };
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: target }).mockResolvedValueOnce({ data: { ...target, version: 1 } });
    api.confirm.mockReturnValue({ destroy: vi.fn() });
    await editor.showModal(id);
    await settle();
    const table = all(root).find((item) => item.type === 'table')!.props;
    (table.rowSelection || table['row-selection']).onChange([line.id]);
    await settle();
    await click(root, '按款财审');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).toHaveBeenCalledWith(base + '/financeStyle', { id, version: 0, lineIds: [line.id] });
    expect(api.getRequest).toHaveBeenCalledTimes(2);
  });
  it('销售转产跟踪只展开与该生产单绑定的可见行', async () => {
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED' } })
      .mockResolvedValueOnce({ data: [{ id: '61', orderNo: 'P-LINK', status: 'APPROVED', lineIds: [line.id] }] });
    await editor.showModal(id);
    await settle();
    await click(root, '关联生产单');
    expect(content(root)).toContain('P-LINK');
    expect(content(root)).toContain('交付进度与齐料');
    expect(content(root)).toContain('订单数量 2');
  });
  it('草稿可整单审核，单据动作仅提交主键和版本', async () => {
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record });
    api.confirm.mockReturnValue({ destroy: vi.fn() });
    await editor.showModal(id);
    await settle();
    await click(root, '审核');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).toHaveBeenCalledWith(base + '/transitions/approve', { id, version: 0 });
  });
  it('长主键与模板、纠错、导出使用销售专有路径', async () => {
    api.postRequest.mockResolvedValueOnce({ data: [] });
    await salesApi.options('skuId', '春', line.skuId);
    expect(api.getRequest).toHaveBeenCalledWith(base + '/skuId/options', { keyword: '春', id: line.skuId });
    await salesApi.importer.downloadTemplate();
    await salesApi.importer.importRows([{ rowNumber: 2, data: { customerId: '客户甲' } }]);
    await salesApi.exportExcel({ pageNum: 1, pageSize: 10, shop: '直营店' });
    expect(api.postRequest).toHaveBeenCalledWith(base + '/imports', { rows: [{ rowNumber: 2, data: { customerId: '客户甲' } }] });
    expect(api.getDownload).toHaveBeenCalledWith(base + '/import-template');
    expect(api.getDownload).toHaveBeenCalledWith(base + '/exports', { pageNum: 1, pageSize: 10, shop: '直营店' });
  });
});
