import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, inject, ref, ssrContextKey } from 'vue';
import { sheetKey } from '/@/components/business/design/row-columns';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import { useDefaultColumnVisibility } from '/@/test-utils/reference-layout';
import Form from '../form.vue';
import PieceCodes from '../components/piece-codes.vue';
import Costs from '../costs.vue';
import Delivery from '../delivery.vue';
import ReferenceValues from '/@/components/business/design/reference-values.vue';
import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
import type { SalesCost, SalesDelivery, SalesLine } from '/@/api/business/sales/order/order-model';
import { amounts, costSummary, deliveryTotals, numberIssue, productionSelection, useSalesAccess, quotaIds } from '../access';
import { salesApi } from '/@/api/business/sales/order/order-api';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  dynamicResources: new Set<string>(),
  references: vi.fn(),
  getDownload: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  warning: vi.fn(),
  allocate: vi.fn(),
  confirm: vi.fn(),
  reload: vi.fn(),
  loadFields: vi.fn(),
  resetChanges: vi.fn(),
  restoreScroll: vi.fn(),

  denied: new Set<string>(),
}));
vi.mock('/@/lib/axios', () => ({
  ...api,
  getRequest: (path: string, ...rest: unknown[]) =>
    path.endsWith('/references') ? api.references(path, ...rest) : api.getRequest(path, ...rest),
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', async (importOriginal) => ({
  ...(await importOriginal<typeof import('/@/lib/session-response')>()),
  captureSession: () => ({}),
  isCurrentSession: () => true,
}));
vi.mock('ant-design-vue', () => ({
  QRCode: () => null,
  message: { warning: api.warning, success: vi.fn(), info: vi.fn() },
  Modal: { confirm: api.confirm },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: api.dynamicResources,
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
    load: api.loadFields,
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
      useDefaultColumnVisibility(attrs);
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
    setup(_, { attrs, slots, expose }) {
      expose({ resetChanges: api.resetChanges, captureScroll: () => api.restoreScroll });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: vi.fn() })] : []);
    },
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
renderVue(PieceCodes, '../components/piece-codes.vue');
renderVue(Costs, '../costs.vue');
renderVue(Delivery, '../delivery.vue');
renderVue(ReferenceValues, '../../../../../components/business/design/reference-values.vue');

const cleanups: (() => void)[] = [];
function mount() {
  const app = renderer.createApp(Form, { onReloadList: api.reload });
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-button',
    'a-modal',
    'a-space',
    'a-spin',
    'a-tag',
    'a-radio',
    'a-radio-button',
    'a-radio-group',
    'a-checkbox',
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
  api.dynamicResources.clear();
  api.references.mockImplementation(async (path: string, params: { ids?: string }) => ({
    data: {
      columns: [{ code: 'ext_1', label: '档案信息' }],
      rows: (params.ids?.split(',') ?? []).map((key) => ({ id: key, values: { ext_1: path.split('/')[3] + '-' + key } })),
    },
  }));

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
    setup(_props, { expose, attrs }) {
      const visible = ref(false);
      expose({ visible, open(data: unknown) { visible.value = true; return api.allocate(data); } });
      return () => visible.value ? h('allocation', attrs) : null;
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
  it('浏览客户和行规格保留来源接口与原行键，不能把规格的主款 ID 当成 SKU', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, lines: [{ ...line }] } });
    await editor.showModal(id);
    await settle();
    const choose = async (label: string, option: { id: string; label: string; itemId?: string }) => {
      api.getRequest.mockResolvedValueOnce({ data: [option] }).mockResolvedValueOnce({ data: [option] });
      const button = all(root).find(el => el.props['aria-label'] === '浏览' + label)!;
      button.props.onClick({ stopPropagation: vi.fn() });
      await settle();
      const table = all(root).find(el => el.type === 'table' && el.props['custom-row'] &&
        el.props['data-source']?.[0]?.id === option.id)!;
      table.props['custom-row'](table.props['data-source'][0]).onDblclick({ target: {} });
      await settle();
      expect(api.getRequest).toHaveBeenCalledWith(base + (label === '客户' ? '/customerId/options' : '/skuId/options'), { keyword: undefined, id: option.id });
    };
    await choose('客户', { id: '9007199254740993200', label: '客户乙' });
    expect(api.getRequest).toHaveBeenCalledWith(base + '/customerId/options', { keyword: undefined, id: undefined });
    expect(panel().draft.customerId).toBe('9007199254740993200');
    await choose('款色尺码', { id: '9007199254740993211', itemId: '112', label: '新款 · 藏蓝 · XL' });
    expect(api.getRequest).toHaveBeenCalledWith(base + '/skuId/options', { keyword: undefined, id: undefined });
    expect(panel().draft.lines[0]).toMatchObject({
      id: line.id, skuId: '9007199254740993211', skuLabel: '新款 · 藏蓝 · XL', po: line.po,
      quantity: line.quantity, rowExtensions: line.rowExtensions,
    });
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('销售规格按真实主键投影，切换规格后停用旧回调，动态字段不进入销售草稿', async () => {
    api.dynamicResources.add('productItem');
    api.getRequest.mockResolvedValueOnce({ data: record });
    const { root, editor, panel } = mount();
    await editor.showModal(id);
    await settle();
    await settle();
    const column = () => (all(root).find((item) => item.type === 'table')!.props.columns as ReferenceColumn<SalesLine>[])
      .find((item) => item.reference)!;
    expect(api.references).toHaveBeenCalledWith('/admin/pageFields/productBarcode/references', { ids: line.skuId, view: 'detail' });
    const prior = column();
    expect(prior.title).toBe('销售规格·档案信息');
    expect(prior.companyDisplay(line)).toBe('productBarcode-' + line.skuId);
    expect(prior.companyDisplay({ id: line.skuId, skuLabel: line.skuLabel })).toBe('—');
    expect(panel().dirty).toBe(false);
    expect(panel().draft.lines[0]).toEqual(line);
    panel().draft.lines[0].skuId = '64';
    await settle();
    await settle();
    expect(prior.companyDisplay(line)).toBe('—');
    expect(column().companyDisplay(panel().draft.lines[0])).toBe('productBarcode-64');
    expect(panel().draft.lines[0].rowExtensions).toEqual(line.rowExtensions);
    api.denied.add('productItem.ext_1');
    expect(column().companyDisplay(panel().draft.lines[0])).toBe('—');
  });
  it('历史套装缺键时只显示原标签，不借用原销售行规格或子款行号，客户仍按授权显示', async () => {
    api.dynamicResources.add('productItem');
    api.dynamicResources.add('customer');
    const part = { id: '951', salesLineId: line.id, parent: '套装', child: '领带', quantity: '1' };
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED', subItems: [part] } });
    const { editor, root } = mount();
    await editor.showModal(id);
    await settle();
    await settle();
    expect(content(root)).toContain('customer-12');
    const table = all(root).find((item) => item.type === 'table' && item.props.columns.some((col: { dataIndex: string }) => col.dataIndex === 'parent'))!;
    expect((table.props.columns as ReferenceColumn<typeof part>[]).some((col) => col.reference)).toBe(false);
    expect(api.references).not.toHaveBeenCalledWith('/admin/pageFields/productBarcode/references', expect.anything());
  });
  it('父子规格独立按套装明细的真实键读取，父规格不覆盖子规格，同名历史值保持不变', async () => {
    api.dynamicResources.add('productItem');
    const part = { id: '100', salesLineId: line.id, parentSkuId: line.skuId, childSkuId: '725', parent: '旧套装', child: '领带', quantity: '1' };
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED', subItems: [part] } });
    const { editor, root, panel } = mount();
    await editor.showModal(id);
    await settle();
    await settle();
    const table = all(root).find((item) => item.type === 'table' && item.props.columns.some((col: { dataIndex: string }) => col.dataIndex === 'child'))!;
    const fields = (table.props.columns as ReferenceColumn<typeof part>[]).filter((col) => col.reference);
    expect(fields.map((field) => field.companyDisplay(part))).toEqual(['productBarcode-' + line.skuId, 'productBarcode-725']);
    expect(fields.map((field) => field.companyDisplay({ ...part, parentSkuId: '701' }))).toEqual(['—', '—']);
    expect(fields.map((field) => field.companyDisplay({ ...part, salesLineId: '20' }))).toEqual(['—', '—']);
    expect(panel().draft.subItems[0]).toEqual(part);
    expect(panel().dirty).toBe(false);
  });
  it('销售物料按授权类别投影，不按同名手工费用和成本行键回填', async () => {
    api.dynamicResources.add('materialItem');
    api.dynamicResources.add('materialAccessory');
    api.denied.add('materialAccessory.code');
    const cost = { id: '78', costMaterialId: '63', costItem: '印花', costMaterialName: '历史印花' };
    const fee = { id: '63', costItem: '印花' };
    api.getRequest.mockResolvedValueOnce({ data: { ...record, costs: [cost, fee] } });
    const { editor, root, panel } = mount();
    await editor.showModal(id);
    await settle();
    all(root).find((item) => item.type === 'a-tabs')!.props['onUpdate:activeKey']('costs');
    await settle();
    await settle();
    expect(api.references).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/materialItem/references', { ids: '63', view: 'detail' });
    const fields = all(root).filter((item) => item.type === 'table')
      .flatMap((item) => item.props.columns as ReferenceColumn<SalesCost>[]).filter((col) => col.reference);
    expect(fields).toHaveLength(1);
    expect(fields[0].companyDisplay(cost)).toBe('materialItem-63');
    expect(fields[0].companyDisplay(fee)).toBe('—');
    expect(panel().draft.costs).toEqual([cost, fee]);
    expect(panel().dirty).toBe(false);
  });
  it('交付跟踪按环节及单据主键取值，匹配销售行后才读取规格，不串用同键的其他环节', async () => {
    for (const source of ['stockSale', 'stockAllocate', 'stockSalereturn', 'productItem', 'basicWarehouse']) api.dynamicResources.add(source);
    const shipment: SalesDelivery = {
      kind: 'sale', id: '73', documentId: '14', salesLineId: line.id, number: 'XS', warehouseId: '316', warehouseName: '甲仓', quantity: '1', status: 'POSTED',
    };
    const allocation: SalesDelivery = { ...shipment, kind: 'allocate', id: '74', warehouseId: undefined };
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED' } })
      .mockResolvedValueOnce({ data: [shipment, allocation, { ...shipment, kind: 'salereturn', salesLineId: '999' }] });
    const { editor, root } = mount();
    await editor.showModal(id);
    await settle();
    await click(root, '销售交付跟踪');
    await settle();
    const table = all(root).find((item) => item.type === 'table' && item.props.columns.some((col: { dataIndex: string }) => col.dataIndex === 'movement'))!;
    const fields = (table.props.columns as ReferenceColumn<SalesDelivery>[]).filter((field) => field.reference);
    expect(fields).toHaveLength(4);
    const warehouse = fields.find((field) => field.title === '仓库·档案信息')!;
    expect(warehouse.companyDisplay(shipment)).toBe('basicWarehouse-316');
    expect(warehouse.companyDisplay(allocation)).toBe('—');
    const sale = fields.find((field) => field.title === '销售出库·档案信息')!;
    expect(sale.companyDisplay(shipment)).toBe('stockSale-14');
    expect(sale.companyDisplay(allocation)).toBe('—');
    expect(fields.find((field) => field.title === '销售规格·档案信息')?.companyDisplay(shipment)).toBe('productBarcode-' + line.skuId);
    expect(api.references).not.toHaveBeenCalledWith('/admin/pageFields/stockSalereturn/references', expect.anything());
  });
  it.each([true, false])('预发后件码窗口保留，只按预览授权读取新码，预览权 %s', async (preview) => {
    api.dynamicResources.add('productItem');
    if (!preview) api.denied.add('sales:order:previewCodes');
    const order = { ...record, status: 'APPROVED' };
    const app = renderer.createApp(PieceCodes, { order, disabled: false, onReloadList: api.reload });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const tag of ['a-button', 'a-alert', 'a-empty', 'a-modal', 'a-popconfirm', 'a-space', 'a-pagination', 'a-spin']) {
      app.component(tag, container(tag));
    }
    const root = node('root');
    app.mount(root);
    cleanups.push(() => app.unmount());
    if (preview) api.getRequest.mockResolvedValueOnce({ data: [] });
    api.postRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: { ...order, version: 5 } });
    if (preview) api.getRequest.mockResolvedValueOnce({ data: [{ seq: 1, skuId: line.skuId, sku: '春装 M', pieceCode: 'PC-DEMO-001' }] });
    await click(root, '订单件码');
    await click(root, '按订单数量预发');
    await settle();
    if (preview) {
      expect(api.references).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/productBarcode/references', { view: 'detail', ids: line.skuId });
      expect(content(root)).toContain('productBarcode-' + line.skuId);
    } else expect(api.references).not.toHaveBeenCalled();
    expect(all(root).find((item) => item.type === 'a-modal')!.props.open).toBe(true);
    expect(api.getRequest).toHaveBeenCalledTimes(preview ? 3 : 1);
    expect(content(root)).toContain(preview ? 'PC-DEMO-001' : '当前账号无权预览');
    const issue = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '按订单数量预发')!;
    expect(issue.props.disabled).toBe(true);
    await issue.props.onClick();
    expect(api.postRequest).toHaveBeenCalledExactlyOnceWith(base + '/issue-codes', { id, version: 0 });
    expect(api.reload).toHaveBeenLastCalledWith(id);
  });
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
  it('失去全部款号范围保留原销售规格快照，禁止引用或导入新规格，撤回原查询权仍隐藏', () => {
    const rights = useSalesAccess();
    api.denied.add('product:item:queryFormalItem');
    expect(rights.write('skuId', true)).toBe(true);
    api.denied.add('product:item:queryDesignItem');
    expect(rights.view('skuId')).toBe(true);
    expect(rights.write('skuId', true)).toBe(false);
    expect(rights.write('skuId', false)).toBe(false);
    expect(rights.hasSources(record)).toBe(false);
    expect(rights.allowed(record, 'approve')).toBe(false);
    expect(rights.canImportOrder()).toBe(false);
    api.denied.add('product:item:query');
    expect(rights.view('skuId')).toBe(false);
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
    const savedLine = { ...line, id: '9007199254740993211' };
    const saved = { ...record, id: '9007199254740993210', version: 5, date: draft.date, dueDate: '2999-01-01', number: 'SO-002', lines: [savedLine] };
    api.postRequest.mockResolvedValueOnce({ data: saved.id });
    api.getRequest.mockResolvedValueOnce({ data: saved });
    const tabs = all(root).find((el) => el.type === 'a-tabs')!.props;
    tabs['onUpdate:activeKey']('remark');
    await settle();
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(base, { customerId: '12', date: draft.date, dueDate: '2999-01-01', lines: [copied] }, undefined);
    expect(editor.visible).toBe(true);
    expect(panel().title).toContain('SO-002');
    expect(panel().dirty).toBe(false);
    expect(panel().draft.lines[0].id).toBe(savedLine.id);
    expect(tabs.activeKey ?? tabs['active-key']).toBe('remark');
    expect(api.loadFields).toHaveBeenLastCalledWith(saved.id, 5, false, undefined, undefined, true);
    expect(api.resetChanges).toHaveBeenCalledOnce();
    expect(api.restoreScroll).toHaveBeenCalledOnce();
    expect(api.reload).toHaveBeenLastCalledWith(saved.id);
    panel().draft.lines[0].quantity = '3';
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: saved.id });
    api.getRequest.mockResolvedValueOnce({ data: { ...saved, version: 9, lines: [{ ...savedLine, quantity: '3' }] } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.putRequest).toHaveBeenCalledWith(base, { id: saved.id, version: 5, lines: [{ id: savedLine.id, quantity: '3' }] }, undefined);
    expect(panel().draft.version).toBe(9);
    expect(panel().dirty).toBe(false);
    expect(editor.visible).toBe(true);
  });
  it('普通校验保留销售草稿，权限被收回后清理订单并锁定原窗口', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record });
    api.putRequest.mockRejectedValueOnce({ code: 10001 }).mockRejectedValueOnce({ response: { status: 403 } });
    await editor.showModal(id);
    await settle();
    panel().draft.lines[0].po = '待校验 PO';
    await settle();
    const save = all(root).find((item) => item.type === 'a-button' && content(item) === '保存草稿')!.props.onClick;
    await save();
    await settle();
    expect(panel().draft.lines[0].po).toBe('待校验 PO');
    expect(panel().dirty).toBe(true);
    await save();
    await settle();
    expect(editor.visible).toBe(true);
    expect(content(root)).toContain('销售订单权限已变化');
    expect(panel().draft.lines).toBeUndefined();
    await save();
    expect(api.putRequest).toHaveBeenCalledTimes(2);
  });
  it('已写入后详情读取失败，窗口提示核对且无法二次提交', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record }).mockRejectedValueOnce(new Error('offline'));
    await editor.showModal(id);
    await settle();
    panel().draft.lines[0].po = '新 PO';
    await settle();
    const save = all(root).find((item) => item.type === 'a-button' && content(item) === '保存草稿')!.props.onClick;
    api.putRequest.mockResolvedValueOnce({ data: id });
    await save();
    await settle();
    expect(editor.visible).toBe(true);
    expect(content(root)).toContain('订单已保存');
    expect(content(root)).not.toContain('新 PO');
    expect(panel().dirty).toBe(false);
    await save();
    expect(api.putRequest).toHaveBeenCalledOnce();
  });
  it('写入成功后回读为已审，以最新版本只读展示，保留有效勾选', async () => {
    const { editor, root, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: record }).mockResolvedValueOnce({ data: { ...record, version: 2, status: 'APPROVED' } });
    await editor.showModal(id);
    await settle();
    const table = all(root).find((item) => item.type === 'table')!.props;
    table['row-selection'].onChange([line.id]);
    panel().draft.lines[0].po = '订单调整';
    api.putRequest.mockResolvedValueOnce({ data: id });
    await settle();
    await click(root, '保存草稿');
    expect(editor.visible).toBe(true);
    expect(panel().draft.version).toBe(2);
    expect(table['row-selection'].selectedRowKeys).toEqual([line.id]);
    expect(content(root)).not.toContain('保存草稿');
  });
  it('已审调量仅发送所选行及版本，缺调价和生产单号权时不显示对应动作', async () => {
    api.dynamicResources.add('productItem');
    const { editor, root } = mount();
    api.denied.add('sales:order:reprice');
    api.denied.add('productionOrder.orderNo');
    const approved = { ...record, status: 'APPROVED', version: 3 };
    api.getRequest.mockResolvedValueOnce({ data: approved })
      .mockResolvedValueOnce({ data: { ...approved, version: 8, lines: [{ ...line, quantity: '12' }] } })
      .mockResolvedValueOnce({ data: { ...approved, version: 9, lines: [{ ...line, quantity: '10' }] } });
    api.putRequest.mockResolvedValueOnce({ data: id }).mockResolvedValueOnce({ data: id });
    await editor.showModal(id);
    await settle();
    expect(content(root)).not.toContain('调价');
    expect(content(root)).not.toContain('关联生产单');
    const button = all(root).find((item) => item.props.onClick && content(item).trim() === '调量')!;
    button.props.onClick({ stopPropagation: vi.fn() });
    await settle();
    all(root).find((item) => item.props['aria-label'] === '新数量')!.props['onUpdate:value']('12');
    await settle();
    const modal = all(root).find((item) => item.type === 'a-modal')!;
    expect(content(modal)).toContain('productBarcode-' + line.skuId);
    await modal.props.onOk();
    await settle();
    expect(api.putRequest).toHaveBeenCalledWith(base + '/adjust', { id, version: 3, lineId: line.id, quantity: '12' });
    expect(editor.visible).toBe(true);
    expect(all(root)).toContain(modal);
    await modal.props.onOk();
    expect(api.putRequest).toHaveBeenCalledTimes(1);
    all(root).find((item) => item.props['aria-label'] === '新数量')!.props['onUpdate:value']('10');
    await settle();
    await modal.props.onOk();
    expect(api.putRequest).toHaveBeenLastCalledWith(base + '/adjust', { id, version: 8, lineId: line.id, quantity: '10' });
  });
  it('调价不回传数量、客户或扩展字段，追溯按原主键访问独立管理端入口', async () => {
    await salesApi.adjust(record, line.id, 'price', '0.00000001');
    expect(api.putRequest).toHaveBeenCalledWith(base + '/adjust', { id, version: 0, lineId: line.id, price: '0.00000001' });
    await salesApi.production(id);
    expect(api.getRequest).toHaveBeenCalledWith(base + '/' + id + '/production');
    await salesApi.closingTransfers(id);
    expect(api.getRequest).toHaveBeenCalledWith(base + '/' + id + '/closing-transfers');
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
  it('配货单保存后继续保留库存与销售两个窗口，订单读取最新可配余量', async () => {
    const target = { ...record, status: 'APPROVED' };
    const { root, editor, panel } = mount();
    api.getRequest.mockResolvedValueOnce({ data: target }).mockResolvedValueOnce({ data: [line] })
      .mockResolvedValueOnce({ data: { ...target, lines: [{ ...line, used: '1', available: '1' }] } });
    await editor.showModal(id);
    await settle();
    await editor.transfer(target);
    await settle();
    const allocation = all(root).find((item) => item.type === 'allocation')!;
    await allocation.props.onSaved();
    await settle();
    expect(editor.visible).toBe(true);
    expect(all(root)).toContain(allocation);
    expect(api.allocate).toHaveBeenCalledOnce();
    expect(panel().draft.lines[0].available).toBe('1');
    expect(api.reload).toHaveBeenLastCalledWith(id);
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
  it('按款转生产要求本单唯一有效明细，未审、关闭、隐藏、过期及未选行不能退回整单', () => {
    const approved = { ...line, styleApproved: 'true', lineClosed: 'false' };
    const target = { ...record, status: 'SUBMITTED', lines: [approved] };
    expect(productionSelection(target, [line.id], true)).toEqual([line.id]);
    expect(productionSelection(target, [], true)).toBeUndefined();
    expect(productionSelection(target, [line.id], false)).toBeUndefined();
    expect(productionSelection(target, [line.id, line.id], true)).toBeUndefined();
    expect(productionSelection(target, ['99'], true)).toBeUndefined();
    expect(productionSelection({ ...target, status: 'DRAFT' }, [line.id], true)).toBeUndefined();
    for (const changed of [{ styleApproved: 'false' }, { lineClosed: 'true' }, { lineClosed: undefined }, { styleApproved: undefined }]) {
      expect(productionSelection({ ...target, lines: [{ ...approved, ...changed }] }, [line.id], true)).toBeUndefined();
    }
    const complete = { ...target, status: 'APPROVED' };
    expect(productionSelection(complete, [], false)).toEqual([]);
    expect(productionSelection(complete, ['99'], true)).toBeUndefined();
    expect(productionSelection(complete, [line.id], false)).toBeUndefined();
  });
  it('已提交单无审核或配货权仍可单独选已审核的款转生产，提交原行键后回读新版本', async () => {
    api.denied.add('sales:order:approve');
    api.denied.add('sales:order:unapprove');
    api.denied.add('sales:order:transfer');
    const approved = { ...line, styleApproved: 'true', lineClosed: 'false' };
    const target = { ...record, status: 'SUBMITTED', lines: [approved, { ...approved, id: '89', skuId: '59', styleApproved: 'false' }] };
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: target }).mockResolvedValueOnce({ data: { ...target, version: 1 } });
    api.confirm.mockReturnValue({ destroy: vi.fn() });
    await editor.showModal(id);
    await settle();
    const table = all(root).find((item) => item.type === 'table')!.props;
    (table.rowSelection || table['row-selection']).onChange([line.id]);
    await settle();
    await click(root, '按款转生产');
    expect(api.confirm.mock.calls[0][0].title).toContain('筛选外明细');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.postRequest).toHaveBeenCalledWith(base + '/style-productions', { id, version: 0, lineIds: [line.id] });
    expect(api.getRequest).toHaveBeenCalledTimes(2);
  });
  it('打开按款转生产确认后勾选发生变化，不回退到整单转产', async () => {
    const target = { ...record, status: 'APPROVED', lines: [{ ...line, styleApproved: 'true', lineClosed: 'false' }] };
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: target });
    api.confirm.mockReturnValue({ destroy: vi.fn() });
    await editor.showModal(id);
    await settle();
    const table = all(root).find((item) => item.type === 'table')!.props;
    const selection = table.rowSelection || table['row-selection'];
    selection.onChange([line.id]);
    await settle();
    await click(root, '按款转生产');
    selection.onChange([]);
    await settle();
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('整单已审核且未勾选时仍走原转产接口，无款审查看权不暴露按款入口', async () => {
    api.denied.add('salesOrder.styleApproved');
    const target = { ...record, status: 'APPROVED', lines: [{ ...line, lineClosed: 'false' }] };
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: target }).mockResolvedValueOnce({ data: { ...target, version: 1 } });
    api.confirm.mockReturnValue({ destroy: vi.fn() });
    await editor.showModal(id);
    await settle();
    await click(root, '手工转生产');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).toHaveBeenCalledWith(base + '/produce', { id, version: 0 });
    expect(api.getRequest).toHaveBeenCalledTimes(2);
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
    api.dynamicResources.add('productionOrder');
    api.dynamicResources.add('productItem');
    const { editor, root } = mount();
    api.getRequest.mockResolvedValueOnce({ data: { ...record, status: 'APPROVED', lines: [line, { ...line, id: '89', skuId: '59' }] } })
      .mockResolvedValueOnce({ data: [{ id: '61', orderNo: 'P-LINK', status: 'APPROVED', lineIds: [line.id] }] });
    await editor.showModal(id);
    await settle();
    await click(root, '关联生产单');
    await settle();
    const modal = all(root).find((item) => item.type === 'a-modal')!;
    expect(content(modal)).toContain('productionOrder-61');
    expect(content(modal)).toContain('productBarcode-' + line.skuId);
    expect(content(modal)).not.toContain('productBarcode-59');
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
