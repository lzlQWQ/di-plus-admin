import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as runtime from 'vue';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { customerPriceApi, type PriceKind } from '/@/api/business/product/price/customer-price-api';
import { PAGE_SIZE } from '/@/constants/common-const';
import { canQueryCustomerPrice, customerPriceAccess, priceChanges, priceIssue } from '/@/components/business/product/sku/customer-price-access';
import CustomerBatchPrices from '/@/components/business/product/sku/components/customer-batch-prices.vue';
import CustomerPrice from '/@/components/business/product/sku/customer-price.vue';
import CustomerPriceForm from '/@/components/business/product/sku/components/customer-price-form.vue';
import CustomerPricePicker from '/@/components/business/product/sku/components/customer-price-picker.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
const notices = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
const hidden = new Set<string>();
const blocked = new Set<string>();
const user = {
  permissionsReady: true,
  hasPermission: (key: string) => !blocked.has(key),
  canViewField: (resource: string, field: string) => !hidden.has(resource + '.' + field),
  canEditField: (resource: string, field: string) => !blocked.has(resource + '.' + field),
};
vi.mock('/@/lib/axios', () => api);
vi.mock('ant-design-vue', () => ({
  message: notices, theme: { useToken: () => ({ token: { value: {} } }) },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
}));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: 'plus', ReloadOutlined: 'reload', SearchOutlined: 'search' }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: 'boolean-select' }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'common-select' }));
vi.mock('/@/components/support/dict-select/index.vue', () => ({ default: 'dict-select' }));
vi.mock('/@/components/support/dict-label/index.vue', () => ({ default: 'dict-label' }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'record-table' }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'table-operator' }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}), isCurrentSession: () => true, isStaleSessionError: () => false, readSaveFailure: (e: unknown) => e,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { h, defineComponent } = await import('vue');
  return { default: defineComponent({
    setup: (_props, { slots, attrs }) => () => attrs.open ? h('panel', attrs, [...slots.default!(), ...slots.footer!({ close: vi.fn() })]) : null,
  }) };
});
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: 'quick-filter' }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('/@/components/business/design/source-fields.vue', () => ({ default: 'source-fields' }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: 'summary' }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: 'decimal' }));

const endpoint = '/admin/product/customer-price';
const sku = { skuId: '9223372036854775804', skuVersion: 0, itemCode: 'KH001', itemName: '衬衫', colorName: '黑', sizeName: 'M', barcode: '00012' };
const row = {
  ...sku, id: '9223372036854775805', version: 0, customerId: '100000000000000001', customerName: '示例客户',
  approvedFlag: false, price: '22.0000', effectiveFrom: '2026-10-01', effectiveTo: '2026-12-31',
};

const cleanup: (() => void)[] = [];
beforeEach(() => {
  vi.clearAllMocks();
  user.permissionsReady = true;
  blocked.clear();
  hidden.clear();
  api.getRequest.mockImplementation(async (url: string) => {
    if (url === endpoint + '/sku/page') return { data: { list: [sku], total: 1 } };
    if (url === endpoint + '/page') return { data: { list: [row], total: 100 } };
    return { data: row };
  });
  api.postRequest.mockResolvedValue({ data: row.id });
  api.putRequest.mockResolvedValue({ data: null });
});
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()));

function prepare(component: Record<string, unknown>, file: string) {
  if (!component.render && component.ssrRender) {
    const filename = fileURLToPath(new URL(file, import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: 'customer-price' });
    const compiled = compileTemplate({
      source: descriptor.template!.content, filename, id: 'customer-price', ssr: false, compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(runtime);
  }
}
async function mount(kind: PriceKind) {
  prepare(CustomerPrice, '../customer-price.vue');
  prepare(CustomerBatchPrices, '../components/customer-batch-prices.vue');
  prepare(CustomerPriceForm, '../components/customer-price-form.vue');
  prepare(CustomerPricePicker, '../components/customer-price-picker.vue');
  const root = node('root');
  const app = renderer.createApp(CustomerPrice, { kind });
  app.provide(runtime.ssrContextKey, { modules: new Set() });
  app.directive('privilege', {});
  for (const name of ['a-modal', 'a-spin', 'a-space', 'a-button', 'a-alert', 'a-form', 'a-form-item', 'a-date-picker', 'a-input',
    'a-card', 'a-row', 'a-pagination', 'a-result', 'a-empty', 'a-tag', 'a-textarea']) app.component(name, container(name));
  app.mount(root);
  cleanup.push(() => app.unmount());
  await settle();
  const controls = (name: string) => all(root).filter((el) => el.type === name);
  const control = (name: string, index = 0) => controls(name)[index].props;
  return { root, control, controls };
}

describe('授权定价范围和载荷', () => {
  it('未获来源查询权时不发起列表请求', async () => {
    blocked.add('customer:archive:query');
    await mount('customer');
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('客户和等级分别校验关联，新增字段权限不会取得修改权或审批权', () => {
    const customer = customerPriceAccess('customer', user);
    const tier = customerPriceAccess('tier', user);
    hidden.add('customer.name');
    expect(canQueryCustomerPrice(user, 'customer')).toBe(false);
    expect(canQueryCustomerPrice(user, 'tier')).toBe(true);
    expect(canQueryCustomerPrice(user)).toBe(true);
    expect(customer.can('query')).toBe(false);
    expect(tier.missing()).toEqual([]);
    hidden.add('productItem.colors');
    expect(tier.view('colorName')).toBe(false);
    expect(customer.label(row)).not.toContain('示例客户');
    hidden.clear();
    blocked.add('productCustomerPrice.price');
    expect(customer.write('price', true)).toBe(true);
    expect(customer.write('price', false)).toBe(false);
    expect(customer.write('customerId', false)).toBe(false);
    expect(customer.write('approvedFlag', false)).toBe(false);
    expect(customer.eligible(row, 'approve')).toBe(true);
    blocked.add('product:customerPrice:approve');
    expect(customer.eligible(row, 'approve')).toBe(false);
    expect(customer.eligible({ ...row, approvedFlag: true }, 'revoke')).toBe(true);
    expect(customer.eligible({ ...row, approvedFlag: undefined }, 'approve')).toBe(false);
  });
  it('条码来源、款名、审核和日期分别受字段权限限制', () => {
    const tier = customerPriceAccess('tier', user);
    hidden.add('productPrice.itemName');
    hidden.add('productCustomerPrice.effectiveTo');
    blocked.add('product:barcode:query');
    expect(tier.view('barcode')).toBe(false);
    expect(tier.view('subItemCode')).toBe(false);
    expect(tier.view('itemName')).toBe(false);
    expect(tier.allowed('approve')).toBe(false);
    expect(tier.write('effectiveFrom', false)).toBe(false);
    expect(tier.write('remark', false)).toBe(true);
  });
  it('保留金额精度，日期含首尾且可清空，跨字段修改不带出隐藏值', () => {
    expect(priceChanges({ price: '22', effectiveTo: null, remark: '无权提交' }, row, (key) => key !== 'remark' && key !== 'effectiveFrom'))
      .toEqual({ effectiveTo: null });
    expect(priceIssue({ price: '99999999999999.9999' }, {}, true)).toBeUndefined();
    expect(priceIssue({ price: '0' }, {}, true)).toBeUndefined();
    expect(priceIssue({ price: '-1' }, {}, false)).toContain('非负');
    expect(priceIssue({ price: '0.00001' }, {}, true)).toContain('4 位');
    expect(priceIssue({ effectiveFrom: row.effectiveTo }, { ...row, effectiveFrom: row.effectiveTo }, false)).toBeUndefined();
    expect(priceIssue({ effectiveFrom: '2027-01-01' }, { ...row, effectiveFrom: '2027-01-01' }, false)).toContain('失效日期');
  });
  it('销售 PO 单独核验来源及新增和修改权，明细清空不改通用价以外的字段', () => {
    const customer = customerPriceAccess('customer', user);
    const tier = customerPriceAccess('tier', user);
    expect(tier.view('po')).toBe(false);
    expect(customer.write('po', true)).toBe(true);
    blocked.add('salesOrderCreate.lines');
    expect(customer.write('po', true)).toBe(false);
    blocked.clear();
    blocked.add('salesOrderCreate.po');
    expect(customer.write('po', true)).toBe(false);
    expect(customer.write('po', false)).toBe(true);
    expect(priceChanges({ po: ' 001 ' }, {}, (key) => customer.write(key, false))).toEqual({ po: '001' });
    expect(priceChanges({ po: '' }, { po: '001' }, (key) => customer.write(key, false))).toEqual({ po: null });
    hidden.add('salesOrder.po');
    expect(priceChanges({ po: '' }, { po: '001' }, (key) => customer.write(key, false))).toEqual({});
    hidden.clear();
    blocked.add('sales:order:query');
    expect(customer.view('po')).toBe(false);
    expect(priceIssue({ po: 'a'.repeat(101) }, {}, false)).toContain('销售 PO');
  });
  it('销售手工取价保留客户、规格与业务日', async () => {
    const params = { skuId: row.skuId, skuVersion: row.skuVersion, customerId: row.customerId, po: '001', effectiveDate: '2026-11-05' };
    await customerPriceApi.quote(params);
    expect(api.getRequest).toHaveBeenCalledWith(endpoint + '/quote', params);
  });
});

describe('客户授权价和等级价操作', () => {
  it('客户调价先选具体记录，逐行验证，零元按原版本提交', async () => {
    const { root, control } = await mount('customer');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '批量调价');
    await click(root, '确认调价');
    expect(notices.warning).toHaveBeenCalledWith('请至少修改一条价格');
    control('decimal')['onUpdate:value']('0');
    api.getRequest.mockResolvedValueOnce({ data: { list: [{ ...row, price: '0.0000', version: 4 }], total: 1 } });
    await settle();
    await click(root, '确认调价');
    expect(api.putRequest).toHaveBeenCalledWith(endpoint + '/batch', { targets: [{ id: row.id, version: 0, price: '0' }] });
    expect(control('a-modal').open).toBe(true);
    expect(control('decimal').placeholder).toBe('原价 0');
    expect(control('record-table').rowSelection.selectedRowKeys).toEqual([row.id]);
    control('decimal')['onUpdate:value']('8');
    api.getRequest.mockResolvedValueOnce({ data: { list: [{ ...row, price: '8.0000', version: 6 }], total: 1 } });
    await settle();
    await click(root, '确认调价');
    expect(api.putRequest).toHaveBeenLastCalledWith(endpoint + '/batch', { targets: [{ id: row.id, version: 4, price: '8' }] });
    expect(control('decimal').placeholder).toBe('原价 8');
    await click(root, '关闭');
    expect(all(root).some((el) => el.type === 'a-modal')).toBe(false);
  });
  it('批量读回失去记录时不关闭、不沿用旧价格或再次调价', async () => {
    const { root, control, controls } = await mount('customer');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '批量调价');
    control('decimal')['onUpdate:value']('50');
    api.getRequest.mockResolvedValueOnce({ data: { list: [], total: 0 } });
    await settle();
    await click(root, '确认调价');
    expect(control('a-modal').open).toBe(true);
    expect(control('a-alert').message).toContain('调价已保存');
    expect(controls('decimal')).toHaveLength(0);
    const repeat = controls('a-button').find((el) => content(el) === '确认调价')!.props;
    expect(repeat.disabled).toBe(true);
    await repeat.onClick();
    expect(api.putRequest).toHaveBeenCalledOnce();
  });
  it.each(['customer', 'tier'] as const)('新建 %s 仅提交该类对象和选择的规格', async (kind) => {
    const { root, control } = await mount(kind);
    await click(root, '新建');
    await click(root, '选择货品规格');
    expect(api.getRequest).toHaveBeenLastCalledWith(endpoint + '/sku/page', expect.objectContaining({ pageNum: 1 }));
    const operator = control('table-operator', 1);
    expect(operator['table-id']).toBe(kind === 'customer' ? 31292 : 31293);
    operator['onUpdate:modelValue']([{ dataIndex: 'price' }, { dataIndex: 'itemCode', width: 222 }]);
    await settle();
    expect(control('record-table', 1).columns).toEqual([{ dataIndex: 'itemCode', width: 222 }]);
    control('record-table', 1)['custom-row'](sku).onDblclick({ target: null });
    await settle();
    control('decimal')['onUpdate:value']('0.0001');
    const customer = kind === 'customer';
    control(customer ? 'common-select' : 'dict-select', 1)['onUpdate:value'](customer ? row.customerId : 'A');
    await settle();
    const current = { ...row, version: 4, price: '0.0001', ...(customer ? {} : { customerId: undefined, customerName: undefined, priceType: 'A' }) };
    api.getRequest.mockResolvedValueOnce({ data: current });
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith(endpoint, { price: '0.0001', skuId: sku.skuId, skuVersion: 0,
      ...(customer ? { customerId: row.customerId } : { priceType: 'A' }) });
    expect(control('panel').open).toBe(true);
    expect(control('panel').dirty).toBe(false);
    expect(control('source-fields').id).toBe(sku.skuId);
    expect(control('decimal').value).toBe('0.0001');
    control('decimal')['onUpdate:value']('8.25');
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: { ...current, version: 5, price: '8.2500', approvedFlag: true } });
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.putRequest).toHaveBeenCalledWith(endpoint, { id: current.id, version: 4, price: '8.25' });
    expect(control('decimal').value).toBe('8.2500');
    expect(control('decimal').disabled).toBe(true);
    expect(control('panel').open).toBe(true);
    expect(control('panel').dirty).toBe(false);
  });
  it.each(['object', 'sku', 'read'])('价格更新成功后回读 %s 异常时保留面板，清空受限资料并阻止重复保存', async (reason) => {
    const { root, control, controls } = await mount('customer');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '详情');
    control('decimal')['onUpdate:value']('12');
    await settle();
    if (reason === 'read') api.getRequest.mockRejectedValueOnce({ code: 30002 });
    else api.getRequest.mockResolvedValueOnce({ data: { ...row, version: 1, ...(reason === 'sku' ? { skuId: '7' } : { customerId: '7' }) } });
    const save = controls('a-button').find((el) => content(el) === '保存')!.props.onClick;
    await click(root, '保存');
    expect(control('panel').open).toBe(true);
    expect(control('a-alert').message).toContain('已保存');
    expect(controls('decimal')).toHaveLength(0);
    await save();
    expect(api.putRequest).toHaveBeenCalledOnce();
  });
  it.each([undefined, -1, 0.3])('不接受缺失或异常的规格版本 %s', async (skuVersion) => {
    const { root, control } = await mount('customer');
    await click(root, '新建');
    const candidate = { ...sku, skuVersion };
    api.getRequest.mockResolvedValueOnce({ data: { list: [candidate], total: 1 } });
    await click(root, '选择货品规格');
    control('record-table', 1)['custom-row'](candidate).onDblclick({ target: null });
    await settle();
    expect(notices.warning).toHaveBeenCalledWith(expect.stringContaining('刷新'));
    expect(content(root)).not.toContain('重新选择规格');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('规格过期后保留草稿，新选同一规格时更新版本再提交', async () => {
    const { root, control, controls } = await mount('customer');
    await click(root, '新建');
    await click(root, '选择货品规格');
    control('record-table', 1)['custom-row'](sku).onDblclick({ target: null });
    await settle();
    control('decimal')['onUpdate:value']('56');
    control('common-select', 1)['onUpdate:value'](row.customerId);
    await settle();
    api.postRequest.mockRejectedValueOnce({ code: 30001, msg: '规格已变化，请重新选择' });
    await click(root, '保存');
    expect(controls('panel')).toHaveLength(1);
    const updated = { ...sku, skuVersion: 7 };
    api.getRequest.mockResolvedValueOnce({ data: { list: [updated], total: 1 } });
    await click(root, '重新选择规格');
    control('record-table', 1)['custom-row'](updated).onDblclick({ target: null });
    await settle();
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenLastCalledWith(endpoint, { price: '56', skuId: sku.skuId, skuVersion: 7, customerId: row.customerId });
  });
  it('来源字段用于等级价查询和导出，重置清除筛选', async () => {
    const { root, control } = await mount('tier');
    const extensionFilter = JSON.stringify({ ext_serial: ['A002'] });
    expect(control('quick-filter').module).toBe('productPrice');
    control('quick-filter').onApply(extensionFilter);
    await settle();
    const applied = { kind: 'tier', pageNum: 1, pageSize: PAGE_SIZE, extensionFilter };
    expect(api.getRequest).toHaveBeenLastCalledWith(endpoint + '/page', applied);
    await click(root, '导出');
    expect(api.getDownload).toHaveBeenCalledWith(endpoint + '/exports', applied);
    await click(root, '重置');
    expect(api.getRequest).toHaveBeenLastCalledWith(endpoint + '/page', { kind: 'tier', pageNum: 1, pageSize: PAGE_SIZE });
  });
  it('无规格查看权时隐藏来源动态筛选', async () => {
    hidden.add('productCustomerPrice.skuId');
    const { controls } = await mount('customer');
    expect(controls('quick-filter')).toHaveLength(0);
  });
  it('条件未查询时导出只使用上次查询值，保留价格类型和分页大小', async () => {
    const { root, control } = await mount('tier');
    await click(root, '规格筛选');
    control('a-input', 1)['onUpdate:value']('黑');
    control('a-input', 2)['onUpdate:value']('M');
    control('a-input', 3)['onUpdate:value']('00012');
    control('dict-select')['onUpdate:value']('A');
    await control('a-form').onFinish();
    control('dict-select')['onUpdate:value']('B');
    await control('a-pagination').onChange(1, 20);
    await click(root, '导出');
    expect(api.getDownload).toHaveBeenCalledWith(endpoint + '/exports',
      { kind: 'tier', priceType: 'A', colorName: '黑', sizeName: 'M', barcode: '00012', pageNum: 1, pageSize: 20 });
    await click(root, '重置');
    expect(api.getRequest).toHaveBeenLastCalledWith(endpoint + '/page', { kind: 'tier', pageNum: 1, pageSize: 20 });
  });
  it('授权详情显示改价时间及原值，隐藏原期间字段', async () => {
    hidden.add('productCustomerPrice.effectiveTo');
    const { root, control } = await mount('customer');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: {
      ...row,
      history: [{ time: '2026-12-01 09:00', operation: '修改价格' }],
      previousPrices: [{ price: '0.0000', po: '00AB', effectiveTo: '2026-11-13', changeTime: '2026-12-01 09:00' }],
    } });
    await click(root, '详情');
    expect(content(root)).toContain('PO 00AB');
    expect(content(root)).toContain('0 元');
    expect(content(root)).toContain('修改价格');
    expect(content(root)).not.toContain('2026-11-13');
  });
  it('审核只提交所选定价的主键及版本', async () => {
    const { root, control } = await mount('customer');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '审核');
    expect(api.putRequest).toHaveBeenCalledWith(endpoint + '/approval', { id: row.id, version: 0 });
  });
  it('仅清空截止日，不覆盖原价或改换客户，保留版本零', async () => {
    const { root, control } = await mount('customer');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '详情');
    expect(control('source-fields').id).toBe(row.skuId);
    expect(control('source-fields').module).toBe('productBarcode');
    control('a-date-picker', 2)['onUpdate:value'](null);
    api.getRequest.mockResolvedValueOnce({ data: { ...row, effectiveTo: null, version: 1 } });
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith(endpoint, { id: row.id, version: 0, effectiveTo: null });
  });
  it('无条码查询权时不加载规格来源动态字段或条码筛选', async () => {
    blocked.add('product:barcode:query');
    const { root, control, controls } = await mount('customer');
    await click(root, '规格筛选');
    expect(controls('a-input')).toHaveLength(3);
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '详情');
    expect(controls('source-fields')).toHaveLength(0);
  });
  it('详情按实时审核状态锁定，旧列表状态不能越过锁定', async () => {
    const { root, control } = await mount('customer');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: { ...row, approvedFlag: true } });
    await click(root, '详情');
    expect(content(root)).not.toContain('保存');
    expect(control('decimal').disabled).toBe(true);
  });
});
