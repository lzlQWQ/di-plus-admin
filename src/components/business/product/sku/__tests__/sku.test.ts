import * as runtime from 'vue';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { canChoose, changes, invalidPrice, skuAccess } from '/@/components/business/product/sku/access';
import { pinLeadingColumns, selectionColumnWidth } from '/@/components/framework/record-list/table-space';
import { mergeColumn, type TableColumn } from '/@/components/support/table-operator/table-column-merge';
import type { SkuModule, SkuRecord } from '/@/api/business/product/sku-model';
import SkuForm from '/@/components/business/product/sku/form.vue';
import { designKey, type provideDesign, type Visible } from '/@/components/business/design/page-design';
import ItemSkus from '/@/views/business/product/item/detail.vue';
import PricePage from '/@/views/business/product/price/list.vue';
import SkuList from '/@/components/business/product/sku/list.vue';

const renderFields = vi.hoisted(() => new Set<string>());
const api = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
const loadItem = vi.hoisted(() => vi.fn());
const saveMap = vi.hoisted(() => vi.fn());
vi.mock('/@/api/business/product/item/item-api', async (original) => {
  const { itemApi } = await original<typeof import('/@/api/business/product/item/item-api')>();
  return { itemApi: { ...itemApi, detail: loadItem, map: saveMap } };
});
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: 'row-settings' }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: 'row-fields' }));
vi.mock('/@/components/framework/record-list/record-preview.vue', () => ({ default: 'record-preview' }));
vi.mock('/@/components/framework/enable-switch/index.vue', () => ({ default: 'enable-switch' }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: 'product-photo' }));
const closePrice = vi.hoisted(() => vi.fn());
vi.mock('/@/components/business/product/sku/customer-price.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return { default: defineComponent({
    setup(_props, { attrs, expose }) {
      expose({ requestClose: closePrice });
      return () => h('customer-price', attrs);
    },
  }) };
});
const notices = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
const resetPanel = vi.hoisted(() => vi.fn());
const restoreScroll = vi.hoisted(() => vi.fn());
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
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: 'quick-filter' }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: 'boolean-select' }));
vi.mock('/@/components/framework/record-list/record-table.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return { default: defineComponent({
    inheritAttrs: false,
    setup: (_props, { attrs, slots }) => () => {
      // 边界用例用每列的实际文本调用业务插槽。原有单列点击测试仍以零值为输入。
      if (renderFields.size) {
        const columns = ((attrs.columns as TableColumn[]) || []).filter((c) => renderFields.has(c.dataIndex));
        const rows = (attrs['data-source'] as Record<string, unknown>[]) || [];
        return h('record-table', attrs, rows.flatMap((record) => columns.map((column) =>
          h('sku-cell', { field: column.dataIndex }, slots.bodyCell?.({ column, record, text: record[column.dataIndex] }))
        )));
      }
      const price = (attrs.columns as TableColumn[] | undefined)?.find((c) => c.dataIndex === 'tagPrice');
      const rows = attrs['data-change-field'] === 'skus' && price ? attrs['data-source'] as object[] : [];
      return h('record-table', attrs, rows.map((record) => slots.bodyCell?.({ column: price, record, text: '0' })));
    },
  }) };
});
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'table-operator' }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}), isCurrentSession: () => true, isStaleSessionError: () => false, readSaveFailure: (e: unknown) => e,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { h, defineComponent } = await import('vue');
  return { default: defineComponent({
    setup(_props, { slots, attrs, expose }) {
      expose({ resetChanges: resetPanel, captureScroll: () => restoreScroll });
      return () => h('panel', attrs, [...slots.default!(), ...slots.footer!({ close: vi.fn() })]);
    },
  }) };
});
vi.mock('/@/components/business/design/source-fields.vue', () => ({ default: 'source-fields' }));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: 'reference-values' }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: 'summary' }));
vi.mock('/@/components/business/product/sku/components/variant-picker.vue', () => ({ default: 'picker' }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: 'decimal' }));

const row = {
  id: '9223372036854775805', itemId: '9223372036854775804', version: 0, itemVersion: 8, itemCode: 'AA001',
  itemColorId: '21', itemSizeId: '32', barcode: '000040.00', disabledFlag: true, priceApprovedFlag: false, barcodeApprovedFlag: false,
};
const allow = () => true;
const cleanup: (() => void)[] = [];
beforeEach(() => {
  user.permissionsReady = true;
  blocked.clear();
  hidden.clear();
  renderFields.clear();
  api.getRequest.mockImplementation(async (url) => ({ data: url.endsWith('/extensions') ? { fields: [] } : row }));
  api.postRequest.mockResolvedValue({ data: row.id });
  api.putRequest.mockResolvedValue({ data: null });
});
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()));

describe('条码及价格授权', () => {
  it('未加载、缺款号查询或缺规格来源时不开放列表', () => {
    const access = skuAccess('productBarcode', user);
    user.permissionsReady = false;
    expect(access.can('query')).toBe(false);
    user.permissionsReady = true;
    blocked.add('product:item:query');
    expect(access.can('query')).toBe(false);
    blocked.clear();
    hidden.add('productItem.skus');
    expect(access.view('barcode')).toBe(false);
  });
  it('关联标签与确认文案复核来源，价格页不能借用无权条码', () => {
    const access = skuAccess('productPrice', user);
    hidden.add('productItem.colors');
    hidden.add('productBrand.name');
    hidden.add('productBarcode.barcode');
    expect(access.label({ ...row, colorName: '秘密色', brandName: '品牌' })).toBe('AA001');
  });
  it('新增权限和修改权限分离，按必填项一次返回缺权清单', () => {
    const access = skuAccess('productBarcode', user);
    blocked.add('productBarcodeCreate.barcode');
    blocked.add('productBarcodeCreate.itemColorId');
    expect(access.missing()).toEqual(['款色', '条码']);
    expect(access.write('barcode', false)).toBe(true);
    blocked.clear();
    blocked.add('productBarcode.barcode');
    expect(access.write('barcode', true)).toBe(true);
    expect(access.write('barcode', false)).toBe(false);
  });
  it('同款换组合不能改写只读尺码、品牌或款号', () => {
    expect(canChoose({ ...row, itemId: '8' }, row, allow)).toBe(false);
    expect(canChoose({ ...row, itemSizeId: '2' }, row, (field) => field === 'itemColorId')).toBe(false);
    expect(canChoose({ ...row, itemBrandId: '2' }, undefined, (field) => field !== 'itemBrandId')).toBe(false);
    expect(canChoose({ ...row, itemColorId: '2' }, row, (field) => field === 'itemColorId')).toBe(true);
  });
  it('新增价格与修改条码均需要来源款色、款码的查看权', () => {
    hidden.add('productItem.colors');
    hidden.add('productItem.sizes');
    expect(skuAccess('productPrice', user).missing()).toEqual(['款色查看', '款码查看']);
    expect(skuAccess('productBarcode', user).locked(row)).toContain('款色');
  });
  it('启停、审核和反审核分别检查权限及状态，缺失不能当成 false', () => {
    const barcode = skuAccess('productBarcode', user);
    const price = skuAccess('productPrice', user);
    expect(barcode.eligible(row, 'enable')).toBe(true);
    expect(barcode.eligible({ ...row, disabledFlag: undefined }, 'disable')).toBe(false);
    expect(barcode.locked({ ...row, disabledFlag: false })).toBeTruthy();
    expect(price.eligible(row, 'approve')).toBe(true);
    expect(price.eligible(row, 'revoke')).toBe(false);
    expect(price.locked({ ...row, priceApprovedFlag: true })).toBeTruthy();
    blocked.add('product:price:approve');
    expect(price.eligible(row, 'approve')).toBe(false);
    expect(price.eligible({ ...row, priceApprovedFlag: true }, 'revoke')).toBe(true);
    hidden.add('productPrice.effectiveTo');
    expect(price.allowed('revoke')).toBe(false);
  });
  it('条码审批单独授权且锁定条码字段，价格审核和启停独立', () => {
    const barcode = skuAccess('productBarcode', user);
    const approved = { ...row, barcodeApprovedFlag: true };
    expect(barcode.eligible(row, 'approve')).toBe(true);
    expect(barcode.eligible(approved, 'approve')).toBe(false);
    expect(barcode.eligible(approved, 'revoke')).toBe(true);
    expect(barcode.eligible(approved, 'enable')).toBe(true);
    expect(barcode.locked(approved)).toContain('条码已审核');
    expect(barcode.locked({ ...row, barcodeApprovedFlag: undefined })).toContain('无法核对');
    expect(skuAccess('productPrice', user).locked(approved)).toBe('');
    blocked.add('product:barcode:approve');
    expect(barcode.eligible(row, 'approve')).toBe(false);
    expect(barcode.eligible(approved, 'revoke')).toBe(true);
    blocked.add('productBarcode.barcodeApprovedFlag');
    expect(barcode.eligible(approved, 'revoke')).toBe(false);
  });
  it('附加条码在价格页复核双方可见权限和条码查询权，在条码页分开授权新增与修改', () => {
    const price = skuAccess('productPrice', user);
    const barcode = skuAccess('productBarcode', user);
    hidden.add('productPrice.oldBarcode');
    hidden.add('productBarcode.externalBarcode');
    expect(price.view('oldBarcode')).toBe(false);
    expect(price.view('externalBarcode')).toBe(false);
    expect(price.view('subItemCode')).toBe(true);
    blocked.add('productBarcodeCreate.subItemCode');
    expect(barcode.write('subItemCode', true)).toBe(false);
    expect(barcode.write('subItemCode', false)).toBe(true);
    blocked.add('product:barcode:query');
    expect(price.view('barcode')).toBe(false);
    expect(price.view('subItemCode')).toBe(false);
    expect(price.eligible({ ...row, subItemCode: '001' }, 'approve')).toBe(false);
    expect(price.locked({ ...row, subItemCode: '001' })).toContain('子款号');
    expect(price.view('barcodeApprovedFlag')).toBe(false);
  });
  it('不展开原记录，保留前导零，空值和未改的价格不会混淆', () => {
    expect(changes(false, row, undefined, allow)).toEqual({ itemSizeId: '32', itemColorId: '21', barcode: '000040.00' });
    expect(changes(true, { tagPrice: '5', costPrice: '0', effectiveTo: null, outPrice: '15' },
      { tagPrice: '5.0000', effectiveTo: '2027-04-01' }, (key) => key !== 'outPrice')).toEqual({ costPrice: '0', effectiveTo: null });
    expect(changes(true, { tagPrice: '99999999999999.9999' }, undefined, allow)).toEqual({ tagPrice: '99999999999999.9999' });
  });
  it('金额精度及日期首尾边界，保留受限列中的未知值', () => {
    expect(invalidPrice({ tagPrice: '0', effectiveFrom: '2027-01-01', effectiveTo: '2027-01-01' }, allow, true)).toBeUndefined();
    expect(invalidPrice({ tagPrice: '-1' }, allow, true)).toContain('非负');
    expect(invalidPrice({ tagPrice: '0.00001' }, allow, true)).toContain('4 位');
    expect(invalidPrice({ tagPrice: '1', effectiveFrom: '2027-01-02', effectiveTo: '2027-01-01' }, allow, true)).toContain('失效');
    expect(invalidPrice({}, allow, true)).toContain('至少');
    expect(invalidPrice({}, allow, false)).toBeUndefined();
  });
});

async function mount(module: SkuModule, create = false, fixedItemId?: string, linkedVersion?: number, source: SkuRecord = row) {
  const root = node('root');
  const reload = vi.fn();
  const skuRows = linkedVersion == null ? undefined : [{ ...row, version: linkedVersion, rowExtensions: { ext_note: ['A'] } }];
  const app = renderer.createApp(SkuForm, { module, fixedItemId, skuRows, onReloadList: reload });
  if (skuRows) {
    const field: Visible = {
      field: { code: 'ext_note', name: '分拣组', anchor: 'rows.skus', kind: 'TEXT', active: true, searchable: true, inList: true },
      create: true, edit: true, options: [],
    };
    app.provide(designKey, { rowFields: runtime.computed(() => [field]) } as ReturnType<typeof provideDesign>);
  }
  for (const name of ['a-spin', 'a-space', 'a-button', 'a-alert', 'a-form', 'a-form-item', 'a-date-picker', 'a-input']) app.component(name, container(name));
  const form = app.mount(root) as InstanceType<typeof SkuForm>;
  cleanup.push(() => app.unmount());
  await form.showModal(create ? undefined : source);
  await settle();
  const controls = (type: string) => all(root).filter((el) => el.type === type);
  return { root, controls, reload, form };
}

async function mountList(module: SkuModule, pricePage = false, records: SkuRecord[] = [row]) {
  api.getRequest.mockResolvedValue({ data: { list: records, total: 100 } });
  const root = node('root');
  const app = pricePage ? renderer.createApp(PricePage) : renderer.createApp(SkuList, { module });
  app.directive('privilege', {});
  const names = ['a-modal', 'a-tabs', 'a-tab-pane', 'a-spin', 'a-space', 'a-button', 'a-alert', 'a-form', 'a-form-item', 'a-date-picker', 'a-input', 'a-card', 'a-row', 'a-pagination', 'a-result', 'a-tag',
    'a-select', 'a-col', 'a-popconfirm', 'a-descriptions', 'a-descriptions-item'];
  for (const name of names) app.component(name, container(name));
  app.mount(root);
  cleanup.push(() => app.unmount());
  await settle();
  return { root, control: (name: string) => all(root).find((el) => el.type === name)!.props };
}

const extendedPrices = {
  tagPrice: '98765432101234.5678', outPrice: '87654321012345.6789', costPrice: '76543210123456.7891',
};
const extendedCode = 'DEMO-L44-' + 'QWERTY2026-'.repeat(5);
const extendedBrand = 'DEMO-L44-' + '长名称排版校验'.repeat(21) + '甲乙丙丁';
function renderedCell(root: ReturnType<typeof node>, key: string) {
  const matches = all(root).filter((el) => el.type === 'sku-cell' && el.props.field === key);
  expect(matches, key).toHaveLength(1);
  return matches[0];
}

describe('条码与价格列表', () => {
  it.each(['productBarcode', 'productPrice'] as const)('%s 查询保留完整长条码和前导零', async (module) => {
    const { root, control } = await mountList(module);
    const field = all(root).find((el) => el.props.placeholder === '输入条码')!;
    const barcode = '00Ab-' + '7'.repeat(145);
    expect(field.props.maxlength).toBe(150);
    field.props['onUpdate:value'](barcode);
    await control('a-form').onFinish();
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(expect.stringMatching(/\/page$/), expect.objectContaining({ barcode }));
  });

  it('完整保存主条码和外部条码，原条码与品牌款号仍限 64 字符', async () => {
    const { root, controls } = await mount('productBarcode');
    const field = (name: string) => controls('a-input').find((el) => el.props.placeholder === name)!.props;
    const barcode = '00Ab-' + '7'.repeat(145);
    const externalBarcode = '0z' + '8'.repeat(98);
    expect(field('扫描或输入条码').maxlength).toBe(150);
    expect(field('输入外部条码').maxlength).toBe(100);
    expect(field('输入原条码').maxlength).toBe(64);
    expect(field('输入品牌款号').maxlength).toBe(64);
    field('扫描或输入条码')['onUpdate:value'](barcode);
    field('输入外部条码')['onUpdate:value'](externalBarcode);
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode', expect.objectContaining({ barcode, externalBarcode }));
  });

  it('价格列表保留 64 位款号和三项互不相同的 14+4 位金额，窄列不省略尾数', async () => {
    for (const key of ['itemCode', ...Object.keys(extendedPrices)]) renderFields.add(key);
    const { root, control } = await mountList('productPrice', false, [{ ...row, itemCode: extendedCode, ...extendedPrices }]);
    const columns: TableColumn[] = control('record-table').columns;
    expect(extendedCode).toHaveLength(64);
    expect(content(renderedCell(root, 'itemCode'))).toBe(extendedCode);
    for (const [key, value] of Object.entries(extendedPrices)) {
      expect(columns.find((c) => c.dataIndex === key)).toMatchObject({ ellipsis: false, width: 132, align: 'right' });
      expect(content(renderedCell(root, key))).toBe(value);
    }
  });
  it('规格价格首屏连续展示款号、色码和三价，横向滚动按空间保留标识', async () => {
    const { control } = await mountList('productPrice');
    const table = control('record-table');
    const columns: TableColumn[] = table.columns;
    const keys = columns.map((c) => c.dataIndex);
    expect(keys.slice(0, 6)).toEqual(['itemCode', 'colorName', 'sizeName', 'tagPrice', 'outPrice', 'costPrice']);
    expect(new Set(keys).size).toBe(keys.length);
    expect(columns.slice(0, 6).reduce((n, c) => n + (c.width ?? 0), selectionColumnWidth + 20)).toBeLessThan(1080);
    expect(columns[0]).toMatchObject({ width: 202, ellipsis: false });
    expect(columns.find((c) => c.dataIndex === 'itemName')?.width).toBe(220);
    const pinned = (width: number, shown = columns) =>
      pinLeadingColumns(shown, table['pin-leading'], width, selectionColumnWidth).filter((c) => c.fixed).map((c) => c.dataIndex);
    // 勾选、滚动条、款号、最宽的款名合计 490px。同一表宽下只显示前六列仍可固定款号。
    expect(pinned(320)).toEqual([]);
    expect(pinned(450)).toEqual([]);
    expect(pinned(450, columns.slice(0, 6))).toEqual(['itemCode']);
    expect(pinned(489)).toEqual([]);
    expect(pinned(490)).toEqual(['itemCode']);
    expect(pinned(615)).toEqual(['itemCode']);
    expect(pinned(616)).toEqual(['itemCode', 'colorName']);
    expect(pinned(729)).toEqual(['itemCode', 'colorName']);
    expect(pinned(730)).toEqual(['itemCode', 'colorName', 'sizeName']);
    expect(pinned(1100)).toEqual(['itemCode', 'colorName', 'sizeName']);
  });
  it('个人可调序、隐藏标识及改列宽，旧设置不恢复撤权的款色和成本价', async () => {
    hidden.add('productPrice.costPrice');
    hidden.add('productItem.colors');
    const { control } = await mountList('productPrice');
    const table = () => control('record-table');
    const initial: TableColumn[] = table().columns;
    expect(initial.map((c) => c.dataIndex).slice(0, 4)).toEqual(['itemCode', 'sizeName', 'tagPrice', 'outPrice']);
    const saved = initial.map((c, i) => ({
      columnKey: c.dataIndex, sort: c.dataIndex === 'outPrice' ? 1 : i + 2, showFlag: c.dataIndex !== 'sizeName', width: 192,
    }));
    const { newColumns } = mergeColumn(initial.map((c) => ({ ...c })), saved);
    control('table-operator')['onUpdate:modelValue']([...newColumns.filter((c) => c.showFlag), { dataIndex: 'colorName' }, { dataIndex: 'costPrice' }]);
    await settle();
    const result: TableColumn[] = table().columns;
    expect(result[0]).toMatchObject({ dataIndex: 'outPrice', width: 192 });
    expect(result.map((c) => c.dataIndex).join(' ')).not.toMatch(/sizeName|colorName|costPrice/);
    expect(pinLeadingColumns(result, table()['pin-leading'], 1100, 48)).toBe(result);
  });
  it('条码页保留原条码顺序，独立于规格价格的固定列', async () => {
    const { control } = await mountList('productBarcode');
    const table = control('record-table');
    expect(table['pin-leading']).toBeUndefined();
    expect(table.columns.slice(0, 4).map((c: TableColumn) => c.dataIndex)).toEqual(['itemCode', 'barcode', 'subItemCode', 'itemName']);
    expect(table.columns.some((c: TableColumn) => c.dataIndex.endsWith('Price'))).toBe(false);
  });
  it('客户价页签独立授权，缺客户权限只保留原价格', async () => {
    blocked.add('customer:archive:query');
    const { root } = await mountList('productPrice', true);
    expect(all(root).filter((el) => el.type === 'a-tab-pane').map((el) => el.props.tab)).toEqual(['规格价格']);
  });
  it('按授权分别显示客户价和等级价，不借用另一页字段权限', async () => {
    hidden.add('productCustomerPrice.priceType');
    const { root } = await mountList('productPrice', true);
    expect(all(root).filter((el) => el.type === 'a-tab-pane').map((el) => el.props.tab)).toEqual(['规格价格', '客户授权价']);
  });
  it('价格页签切换保留客户价未保存的录入，确认关闭后可切换等级价', async () => {
    const { root, control } = await mountList('productPrice', true);
    expect(all(root).filter((el) => el.type === 'a-tab-pane').map((el) => el.props.tab)).toEqual(['规格价格', '客户授权价', '客户等级价']);
    await control('a-tabs').onChange('customer');
    expect(control('a-tabs')['active-key']).toBe('customer');
    closePrice.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await control('a-tabs').onChange('tier');
    expect(control('a-tabs')['active-key']).toBe('customer');
    await control('a-tabs').onChange('tier');
    expect(control('a-tabs')['active-key']).toBe('tier');
  });
  it('来源查询权缺失时不取列表或候选', async () => {
    blocked.add('product:item:query');
    await mountList('productBarcode');
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('翻页和导出沿用已应用筛选，重置保留分页大小', async () => {
    const { root, control } = await mountList('productPrice');
    control('a-input')['onUpdate:value']('AB');
    control('a-date-picker')['onUpdate:value']('2026-12-27');
    await control('a-form').onFinish();
    await settle();
    control('a-input')['onUpdate:value']('尚未查询');
    await control('a-pagination').onChange(1, 20);
    await control('a-pagination').onChange(2, 20);
    const applied = { itemCode: 'AB', effectiveDate: '2026-12-27', pageNum: 2, pageSize: 20 };
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price/page', applied);
    await click(root, '导出');
    expect(api.getDownload).toHaveBeenCalledWith('/admin/product/price/exports', applied);
    await click(root, '重置');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price/page', { pageNum: 1, pageSize: 20 });
  });
  it('审码与价格使用不同审核地址，子款筛选跟随导出', async () => {
    const { root, control } = await mountList('productBarcode');
    await click(root, '更多筛选');
    await settle();
    all(root).find((el) => el.props.placeholder === '输入子款号')!.props['onUpdate:value']('A02');
    await control('a-form').onFinish();
    await settle();
    await click(root, '导出');
    expect(api.getDownload).toHaveBeenCalledWith('/admin/product/barcode/exports', expect.objectContaining({ subItemCode: 'A02' }));
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '审核');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode/approval', { id: row.id, itemId: row.itemId, version: 0 });
  });
  it('批量调价独立授权，空值保留，零价按已勾选规格携带版本提交', async () => {
    const { root, control } = await mountList('productPrice');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '批量调价');
    await click(root, '确认调价');
    expect(notices.warning).toHaveBeenCalledWith('请至少填写一项价格');
    control('decimal')['onUpdate:value']('0');
    api.getRequest.mockResolvedValueOnce({ data: { list: [{ ...row, version: 5, tagPrice: '0.0000' }], total: 1 } });
    await settle();
    await click(root, '确认调价');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/price/batch', {
      itemId: row.itemId, targets: [{ itemId: row.itemId, id: row.id, version: 0 }], tagPrice: '0',
    });
    expect(control('a-modal').open).toBe(true);
    expect(control('record-table').rowSelection.selectedRowKeys).toEqual([row.id]);
    expect(all(root).find((el) => content(el) === '确认调价' && el.type === 'a-button')?.props.disabled).toBe(true);
    control('decimal')['onUpdate:value']('3');
    api.getRequest.mockResolvedValueOnce({ data: { list: [], total: 0 } });
    await settle();
    await click(root, '确认调价');
    expect(api.putRequest).toHaveBeenLastCalledWith('/admin/product/price/batch', {
      itemId: row.itemId, targets: [{ itemId: row.itemId, id: row.id, version: 5 }], tagPrice: '3',
    });
    expect(control('a-modal').open).toBe(true);
    expect(control('a-alert').message).toContain('调价已保存');
    expect(all(root).some((el) => el.type === 'decimal')).toBe(false);
  });
  it('只有普通价格修改权不允许批量调价', async () => {
    blocked.add('product:price:batchUpdate');
    const { root } = await mountList('productPrice');
    expect(content(root)).not.toContain('批量调价');
  });
  it('批量刷新后列表换序，未变更的等价金额保留原版本，次次按主键定位', async () => {
    const one = { ...row, tagPrice: '8' };
    const two = { ...row, id: '72', tagPrice: '0', version: 5 };
    const { root, control } = await mountList('productPrice', false, [one, two]);
    control('record-table').rowSelection.onChange([one.id, two.id]);
    await settle();
    await click(root, '批量调价');
    control('decimal')['onUpdate:value']('0');
    api.getRequest.mockResolvedValueOnce({ data: { list: [two, { ...one, tagPrice: '0.00', version: 9 }], total: 2 } });
    await settle();
    await click(root, '确认调价');
    const before = control('record-table').rowSelection.selectedRowKeys;
    expect([...before].sort()).toEqual([one.id, two.id].sort());
    control('decimal')['onUpdate:value']('3');
    api.getRequest.mockResolvedValueOnce({ data: { list: [{ ...two, version: 6, tagPrice: '3' }, { ...one, version: 10, tagPrice: '3' }], total: 2 } });
    await settle();
    await click(root, '确认调价');
    expect(api.putRequest).toHaveBeenLastCalledWith('/admin/product/price/batch', {
      itemId: row.itemId, tagPrice: '3', targets: [
        { itemId: row.itemId, id: one.id, version: 9 },
        { itemId: row.itemId, id: two.id, version: 5 },
      ],
    });
    await click(root, '关闭');
    expect(all(root).some((el) => el.type === 'a-modal')).toBe(false);
  });
  it('不能以计价反推出被隐藏的出货价', async () => {
    hidden.add('productPrice.outPrice');
    const { root } = await mountList('productPrice');
    expect(content(root)).not.toContain('派工计价');
  });
  it('计价试算携带版本和原始数量，不回传原价及金额', async () => {
    blocked.add('stock:transport:query');
    const { root, control } = await mountList('productPrice');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: [{ id: '9', name: '车间' }] });
    await click(root, '派工计价');
    control('a-select')['onUpdate:value']('9');
    all(root).filter((item) => item.type === 'a-input').at(-1)!.props['onUpdate:value']('装卸');
    control('decimal')['onUpdate:value']('10.000001');
    api.getRequest.mockResolvedValueOnce({ data: { basePrice: '10', multiple: '0.1', adjustPrice: '11', amount: '110.000011' } });
    await settle();
    await click(root, '试算');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price-ratio/quotes', {
      skuId: row.id, skuVersion: row.version, warehouseId: '9', dispatchType: '装卸', quantity: '10.000001',
    });
    expect(content(root)).not.toContain('确认计价');
  });
  it('勾选启用只提交规格、款号、版本和目标状态', async () => {
    const { root, control } = await mountList('productBarcode');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '启用');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode/status', { id: row.id, itemId: row.itemId, version: 0, disabledFlag: false });
  });
});

describe('款号内嵌货品规格', () => {
  async function mountVariants(extra = {}, hasEdits = false, hiddenButtons?: string[]) {
    const item = {
      id: row.itemId, version: 8, code: row.itemCode, disabledFlag: false, skuScopeSupported: true,
      skus: [row, { ...row, id: '11', version: 3, subItemCode: '001' }], ...extra,
    };
    const { skus } = item;
    const colors = 'colors' in item ? item.colors : [];
    const root = node('root');
    const refresh = vi.fn();
    const app = renderer.createApp(ItemSkus, { item, colors, blocked: hasEdits, onRefresh: refresh });
    if (hiddenButtons) {
      app.provide(designKey, {
        rowFields: runtime.computed<Visible[]>(() => []),
        designing: runtime.ref(false),
        schema: runtime.ref({ appearance: { buttons: hiddenButtons } }),
      } as ReturnType<typeof provideDesign>);
    }
    for (const name of ['a-spin', 'a-space', 'a-button', 'a-alert', 'a-form', 'a-form-item', 'a-date-picker', 'a-input', 'a-input-search',
      'a-row', 'a-col', 'a-pagination', 'a-tag', 'a-popconfirm', 'a-select', 'a-select-option', 'a-checkbox', 'a-empty']) app.component(name, container(name));
    app.mount(root);
    cleanup.push(() => app.unmount());
    await settle();
    const table = () => all(root).find((el) => el.type === 'record-table')!.props;
    table().onRowsChange(skus);
    await settle();
    table().rowSelection.onChange(skus.map((r) => r.id));
    await settle();
    return { root, refresh, item, skus, table };
  }
  const variants = {
    colors: [{ id: '21', code: 'R', name: '红', disabledFlag: false }],
    sizes: [{ id: '32', code: 'L', name: '大', disabledFlag: false }],
  };
  it('分品牌和已用款色图同时存在时按关联键显示长品牌并保留三项金额原值', async () => {
    for (const key of ['itemBrandId', 'garmentFile', ...Object.keys(extendedPrices)]) renderFields.add(key);
    const photo = { id: '9223372036854775782', fileName: 'DEMO-款色.png' };
    const colors = [{ ...variants.colors[0], imageFile: photo }];
    const brand = { id: '9223372036854775783', brandId: '9223372036854775784', brandName: extendedBrand };
    const sku = { ...row, itemCode: extendedCode, itemBrandId: brand.id, ...extendedPrices };
    const { root, table } = await mountVariants({
      ...variants, code: extendedCode, splitBrandFlag: true, colors, skus: [sku],
      brands: [{ id: brand.brandId, brandName: 'DEMO-其他关联' }, brand],
    });
    const columns: TableColumn[] = table().columns;
    expect(columns.slice(0, 8).map((c) => c.width)).toEqual([176, 152, 96, 182, 98, 102, 102, 102]);
    expect(extendedBrand).toHaveLength(160);
    expect(content(renderedCell(root, 'itemBrandId'))).toBe(extendedBrand);
    const image = all(renderedCell(root, 'garmentFile')).find((el) => el.type === 'product-photo');
    expect(image?.props.file).toEqual(photo);
    for (const [key, value] of Object.entries(extendedPrices)) {
      const cell = renderedCell(root, key);
      expect(content(cell)).toBe(value);
      expect(all(cell).find((el) => el.type === 'button')?.props['aria-label']).toContain(value);
    }
  });
  it('款色图和分品牌同时存在时，首屏仍完整展示色码、条码及三价', async () => {
    const { table } = await mountVariants({ ...variants, splitBrandFlag: true, colors: [{ ...variants.colors[0], imageFile: 'photo' }] });
    const columns = table().columns as TableColumn[];
    const fields = columns.map((c) => c.dataIndex);
    expect(fields.slice(0, 8)).toEqual(['itemColorId', 'itemSizeId', 'itemBrandId', 'barcode', 'garmentFile', 'tagPrice', 'outPrice', 'costPrice']);
    const leading = columns.slice(0, 8);
    expect(leading.map((c) => c.width)).toEqual([176, 152, 96, 182, 98, 102, 102, 102]);
    // 表格会按表头文字和操作区扩列，首屏预算还需扣除勾选、边框和纵向滚动条。
    const occupied = leading.reduce((n, c) => n + Math.max(96, c.width ?? 160, c.title.length * 14 + 56), selectionColumnWidth + 20);
    expect(occupied).toBeLessThan(1080);
    const pinned = (width: number, shown = columns) =>
      pinLeadingColumns(shown, table()['pin-leading'], width, selectionColumnWidth).filter((c) => c.fixed).map((c) => c.dataIndex);
    expect(pinned(1080)).toEqual(fields.slice(0, 4));
    expect(pinned(1100)).toEqual(fields.slice(0, 4));
    const withSource = [...columns.slice(0, 4), { dataIndex: 'ref_size', title: '尺码·测试', width: 272 }, ...columns.slice(4)];
    expect(pinned(390, withSource)).toEqual([]);
    expect(pinned(515, withSource)).toEqual([]);
    expect(pinned(516, withSource)).toEqual(fields.slice(0, 1));
    expect(pinned(945, withSource)).toEqual(fields.slice(0, 3));
    expect(pinned(946, withSource)).toEqual(fields.slice(0, 4));
  });
  it('没有款色图或无成本价权限时保留品牌和其余价格的常规宽度', async () => {
    const noPhoto = await mountVariants({ ...variants, splitBrandFlag: true });
    const regular = noPhoto.table().columns as TableColumn[];
    expect(regular.map((c) => c.dataIndex)).not.toContain('garmentFile');
    expect(regular.slice(0, 7).map((c) => c.width)).toEqual([176, 152, 120, 182, 120, 120, 120]);
    hidden.add('productPrice.costPrice');
    const restricted = await mountVariants({ ...variants, splitBrandFlag: true, colors: [{ ...variants.colors[0], imageFile: 'photo' }] });
    const visible = restricted.table().columns as TableColumn[];
    expect(visible.map((c) => c.dataIndex)).not.toContain('costPrice');
    expect(visible.slice(0, 7).map((c) => c.width)).toEqual([176, 152, 120, 182, 98, 120, 120]);
  });
  it('多选时点击第二行零价直达该行，保持原选择，未改动不写入', async () => {
    const { root, table, skus } = await mountVariants(variants);
    const links = all(root).filter((el) => el.props.class === 'sku-price');
    expect(links.map(content)).toEqual(['0', '0']);
    api.getRequest.mockResolvedValueOnce({ data: { list: [] } }).mockResolvedValueOnce({ data: skus[1] });
    await links[1].props.onClick({ stopPropagation: vi.fn() });
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith('/admin/product/price/candidates', expect.objectContaining({ id: skus[1].id, itemId: row.itemId }));
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price/' + skus[1].id);
    expect(table().rowSelection.selectedRowKeys).toEqual(skus.map((sku) => sku.id));
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('已翻页的价格入口不能误开当前勾选行，款号未保存时移除入口', async () => {
    const { root, table, skus } = await mountVariants(variants);
    const old = all(root).find((el) => el.props.class === 'sku-price')!;
    table().onRowsChange([skus[1]]);
    table().rowSelection.onChange([skus[1].id]);
    await settle();
    await old.props.onClick({ stopPropagation: vi.fn() });
    expect(api.getRequest).not.toHaveBeenCalled();
    const edited = await mountVariants(variants, true);
    expect(all(edited.root).some((el) => el.props.class === 'sku-price')).toBe(false);
  });
  it('缺价格款号查看权时保留可见零价且无直达入口', async () => {
    hidden.add('productPrice.itemId');
    const { root, table } = await mountVariants(variants);
    expect(table().columns).toContainEqual(expect.objectContaining({ dataIndex: 'tagPrice' }));
    expect(all(root).filter((el) => el.props.class === 'sku-value').map(content)).toEqual(['0', '0']);
    expect(all(root).some((el) => el.props.class === 'sku-price')).toBe(false);
  });
  it('公司设计隐藏规格价格时，仅显示金额，不从表格恢复入口', async () => {
    const { root, table } = await mountVariants(variants, false, ['详情·规格价格']);
    expect(table().columns).toContainEqual(expect.objectContaining({ dataIndex: 'tagPrice' }));
    expect(all(root).some((el) => el.props.class === 'sku-price')).toBe(false);
    table().rowSelection.onChange([row.id]);
    await settle();
    await click(root, '规格价格');
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('旧服务未确认支持选中范围时不发起整款写入，绕过禁用按钮也不能发起', async () => {
    const { root } = await mountVariants({ ...variants, splitBrandFlag: false, skuScopeSupported: undefined });
    expect(all(root).some((entry) => entry.props.message?.includes('避免整款写入'))).toBe(true);
    for (const label of ['生成规格', '更新未审核价格']) {
      const button = all(root).find((entry) => entry.type === 'a-button' && content(entry).trim() === label)!;
      expect(button.props.disabled).toBe(true);
      await button.props.onClick();
      await settle();
    }
    expect(content(root)).not.toMatch(/确认生成|确认更新/);
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('分品牌生成只提交勾选组合及对应外码，保留长品牌关系主键', async () => {
    const brands = [{ id: '9223372036854775801', brandId: '10', brandName: '甲' }, { id: '102', brandId: '20', brandName: '乙' }];
    api.getRequest.mockImplementation(async (url) => ({ data: url.endsWith('/brand/options')
      ? brands.map((entry) => ({ value: entry.brandId, label: entry.brandName })) : { fields: [] } }));
    const { root } = await mountVariants({ ...variants, splitBrandFlag: true, brands });
    await click(root, '生成规格');
    const panel = all(root).find((el) => el.props.title === '按组合补齐规格')!;
    const table = all(panel).find((el) => el.type === 'record-table')!.props;
    const id = table['data-source'][0].id;
    table['row-selection'].onChange([id]);
    await settle();
    panel.props.draft.manual[id] = '001';
    await settle();
    await click(panel, '确认生成（1）');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/product/item/sku', expect.objectContaining({
      skuCombinations: [{ itemColorId: '21', itemSizeId: '32', itemBrandId: brands[0].id }],
      itemBrandIds: [brands[0].id], barcodes: [{ itemColorId: '21', itemSizeId: '32', barcode: '001', itemBrandId: brands[0].id }],
    }));
  });
  it('规格详情按唯一勾选打开，多选禁用，双击明确指定行时独立打开', async () => {
    const { root, table, skus } = await mountVariants();
    const [first, second] = skus;
    const details = () => all(root).find((entry) => entry.type === 'a-button' && content(entry).trim() === '规格详情')!.props;
    const preview = () => all(root).find((entry) => entry.type === 'record-preview')!.props.list;
    expect(details().disabled).toBe(true);
    table().customRow(first).onClick({ detail: 1, target: {} });
    await settle();
    await details().onClick();
    expect(preview().previewOpen).toBe(false);
    table().rowSelection.onChange([second.id]);
    await settle();
    await click(root, '规格详情');
    expect(preview().current.id).toBe(second.id);
    expect(preview().previewOpen).toBe(true);
    preview().closePreview();
    table().customRow(first).onDblclick({ target: {} });
    await settle();
    expect(preview().current.id).toBe(first.id);
    expect(preview().single.id).toBe(second.id);
  });
  it('未选择组合时不能按整款生成', async () => {
    const { root } = await mountVariants({ ...variants, splitBrandFlag: false });
    await click(root, '生成规格');
    const button = all(root).find((el) => el.type === 'a-button' && content(el).includes('确认生成'))!;
    expect(button.props.disabled).toBe(true);
    await button.props.onClick();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('更新价格继承主表勾选，排除子款并提交原版号', async () => {
    const { root, refresh } = await mountVariants({ ...variants, splitBrandFlag: false, tagPrice: '0' });
    await click(root, '更新未审核价格');
    expect(api.putRequest).not.toHaveBeenCalled();
    await click(root, '确认更新（1）');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/item/sku/price', {
      id: row.itemId, version: 8, priceTargets: [{ id: row.id, version: 0 }],
    });
    expect(refresh).toHaveBeenCalledOnce();
  });
  it('无价格查询权时隐藏价格、日期、待审数及审核入口', async () => {
    blocked.add('product:price:query');
    const { root, table } = await mountVariants();
    expect(content(root)).not.toMatch(/价格待审|审核价格|更新未审核价格|规格价格/);
    expect(table().columns.map((c: {dataIndex:string}) => c.dataIndex).join(' ')).not.toMatch(/Price|priceApprovedFlag|effectiveFrom|effectiveTo/);
  });
  it('价格审核字段不可见时无待审数及审核操作，保留有权查看的金额', async () => {
    hidden.add('productPrice.priceApprovedFlag');
    const { root, table } = await mountVariants();
    expect(content(root)).not.toMatch(/价格待审|审核价格/);
    expect(table().columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'priceApprovedFlag' }));
    expect(table().columns).toContainEqual(expect.objectContaining({ dataIndex: 'tagPrice' }));
  });
  it('套装规格只提交选中行的完整组成，原对照保留版本，自动补齐只写空项', async () => {
    const { root, table } = await mountVariants({
      setFlag: true, splitBrandFlag: false, colors: [{ id: '21', code: 'R' }], sizes: [{ id: '32', code: 'M' }],
      parts: [{ id: '101', childItemId: '201', quantity: 1 }, { id: '102', childItemId: '202', quantity: 1 }],
      mappings: [{ id: '401', version: 3, partId: '101', setSkuId: row.id, childSkuId: '501' },
        { id: '402', version: 1, partId: '102', setSkuId: '11', childSkuId: '999' }],
    });
    table().rowSelection.onChange([row.id]);
    await settle();
    loadItem.mockImplementation(async (id) => ({ data: {
      id, splitBrandFlag: false, colors: [{ id: '31', code: 'R' }], sizes: [{ id: '42', code: 'M' }],
      skus: [{ ...row, itemId: id, id: id === '201' ? '501' : '502', itemColorId: '31', itemSizeId: '42', disabledFlag: false }],
    } }));
    await click(root, '套装对照');
    await click(root, '按同色同码补齐空项（1）');
    expect(saveMap).not.toHaveBeenCalled();
    const panel = all(root).find((el) => el.props.title === '套装规格对照')!;
    await click(panel, '保存');
    expect(saveMap).toHaveBeenCalledWith({ id: row.itemId, version: 8 }, row.id, [
      { id: '401', version: 3, partId: '101', childSkuId: '501' }, { partId: '102', childSkuId: '502' },
    ]);
  });
  it('选多行审码沿用单独审核权，逐行确认款号和规格版本，最后刷新一次', async () => {
    const { root, refresh, item } = await mountVariants();
    loadItem.mockResolvedValueOnce({ data: { ...item, version: 9 } });
    await click(root, '审核条码');
    expect(api.putRequest).toHaveBeenCalledTimes(2);
    expect(api.putRequest).toHaveBeenLastCalledWith('/admin/product/barcode/approval', { itemId: row.itemId, id: '11', version: 3 });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('其他人改动款号时中断后续审码', async () => {
    const { root, refresh, item } = await mountVariants();
    loadItem.mockResolvedValueOnce({ data: { ...item, version: 10 } });
    await click(root, '审核条码');
    expect(api.putRequest).toHaveBeenCalledTimes(1);
    expect(notices.error).toHaveBeenCalledWith(expect.stringContaining('中止'));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('缺来源查询权限时子款号、审码按钮及详情入口均不显示', async () => {
    blocked.add('product:barcode:query');
    const { root, table } = await mountVariants();
    expect(content(root)).not.toMatch(/审核条码|条码详情|新增条码/);
    expect(table().columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'subItemCode' }));
    expect(table().columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'barcode' }));
  });
});

describe('规格表单实际提交', () => {
  it.each(['productBarcode', 'productPrice'] as const)('%s 已存记录只用规格主键读取一次款号，新增时只读选中款号', async (module) => {
    const detail = await mount(module);
    expect(detail.controls('source-fields').map(el => el.props)).toEqual([expect.objectContaining({ module, id: row.id })]);
    expect(detail.controls('reference-values').filter(el => el.props.source === 'productItem')).toHaveLength(0);
    const fresh = await mount(module, true);
    fresh.controls('picker')[0].props.onChoose(row);
    await settle();
    expect(fresh.controls('source-fields')).toHaveLength(0);
    expect(fresh.controls('reference-values').filter(el => el.props.source === 'productItem').map(el => el.props.id)).toEqual([row.itemId]);
  });
  it.each(['productBarcode', 'productPrice'] as const)('%s 无款号关联时仍能看基本列，不显示两种款号引用', async (module) => {
    for (const field of [module + '.itemId', 'productItem.code']) {
      hidden.clear();
      hidden.add(field);
      const { controls, root } = await mount(module);
      expect(controls('source-fields')).toHaveLength(0);
      expect(controls('reference-values').filter(el => el.props.source === 'productItem')).toHaveLength(0);
      expect(content(root)).not.toContain(row.itemCode);
      expect(controls(module === 'productPrice' ? 'decimal' : 'a-input')).not.toHaveLength(0);
    }
  });
  it('内嵌条码详情只读展示同版规格动态值，过期时隐藏', async () => {
    const first = await mount('productBarcode', false, row.itemId, row.version);
    expect(first.controls('row-fields')[0].props).toMatchObject({ editable: false, row: { rowExtensions: { ext_note: ['A'] } } });
    const old = await mount('productBarcode', false, row.itemId, row.version + 1);
    expect(old.controls('row-fields')).toHaveLength(0);
    expect(content(old.root)).toContain('规格版本已变化');
  });
  it('新建条码检查款号规格的必填列，只写授权的新增字段', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { fields: ['ext_note', 'ext_locked'].map((code) => ({
      field: { code, anchor: 'rows.skus', name: '分拣组', active: true, required: true, kind: 'TEXT' },
      create: code === 'ext_note', edit: true, options: [],
    })) } });
    const { root, controls } = await mount('productBarcode', true);
    controls('picker')[0].props.onChoose(row);
    controls('a-input')[0].props['onUpdate:value']('0010');
    await settle();
    await click(root, '保存');
    expect(notices.warning).toHaveBeenCalledWith('请填写「分拣组」');
    expect(api.postRequest).not.toHaveBeenCalled();
    controls('row-fields')[0].props.row.rowExtensions = { ext_note: ['A'], ext_locked: ['B'] };
    await settle();
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/product/barcode', expect.objectContaining({ rowExtensions: { ext_note: ['A'] } }));
  });
  it('已锁定组合不允许重新选择，码值仍可按授权修改', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { ...row, combinationEditable: false } });
    const { controls } = await mount('productBarcode');
    expect(controls('picker')).toHaveLength(0);
    expect(controls('a-input')[0].props.disabled).toBe(false);
  });
  it('有权清空原条码，锁定组合不提交子款号，隐藏外部条码', async () => {
    hidden.add('productBarcode.externalBarcode');
    api.getRequest.mockResolvedValueOnce({ data: { ...row, oldBarcode: '0000', combinationEditable: false } });
    const { controls, root } = await mount('productBarcode');
    const field = (key: string) => controls('a-input').find((el) => el.props.placeholder === '输入' + key);
    expect(field('外部条码')).toBeUndefined();
    expect(field('子款号')?.props.disabled).toBe(true);
    field('原条码')!.props['onUpdate:value']('');
    field('品牌款号')!.props['onUpdate:value']('  0001 ');
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode', { id: row.id, itemId: row.itemId, version: 0, oldBarcode: null, brandItemCode: '0001' });
  });
  it('子款名需配子款号，新增后保留原文，已选组合之外不带入旧资料', async () => {
    const { root, controls } = await mount('productBarcode', true);
    const field = (key: string) => controls('a-input').find((el) => el.props.placeholder === '输入' + key)!;
    controls('picker')[0].props.onChoose({ ...row, oldBarcode: 'OLD' });
    controls('a-input')[0].props['onUpdate:value']('0010');
    field('子款名').props['onUpdate:value']('绣花');
    await settle();
    await click(root, '保存');
    expect(notices.warning).toHaveBeenCalledWith('填写子款名时必须填写子款号');
    expect(api.postRequest).not.toHaveBeenCalled();
    field('子款号').props['onUpdate:value']('01');
    await settle();
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/product/barcode', {
      itemId: row.itemId, itemVersion: 8, itemColorId: '21', itemSizeId: '32', barcode: '0010', subItemCode: '01', subItemName: '绣花',
    });
  });
  it('允许换色时仅提交变化的款色，不改写款码、品牌和条码', async () => {
    blocked.add('productBarcode.itemSizeId');
    blocked.add('productBarcode.barcode');
    api.getRequest.mockResolvedValueOnce({ data: { ...row, combinationEditable: true } });
    const { controls, root } = await mount('productBarcode');
    controls('picker')[0].props.onChoose({ ...row, itemColorId: '22' });
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode', { id: row.id, itemId: row.itemId, version: 0, itemColorId: '22' });
  });
  it('新增条码用款号版本且不回传价格或只读键', async () => {
    const { root, controls, reload, form } = await mount('productBarcode', true);
    controls('picker')[0].props.onChoose(row);
    controls('a-input')[0].props['onUpdate:value']('000040.00');
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: { ...row, version: 7, barcode: '000040.00' } });
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/product/barcode', {
      itemId: row.itemId, itemVersion: 8, itemColorId: '21', itemSizeId: '32', barcode: '000040.00',
    });
    expect(reload).toHaveBeenCalledWith(row.id);
    expect(form.open).toBe(true);
    expect(controls('panel')[0].props.dirty).toBe(false);
    expect(controls('a-input')[0].props.value).toBe('000040.00');
    expect(resetPanel).toHaveBeenCalledOnce();
    expect(restoreScroll).toHaveBeenCalledOnce();
    controls('a-input')[0].props['onUpdate:value']('000040.01');
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: { ...row, version: 9, barcode: '000040.01' } });
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode', {
      id: row.id, itemId: row.itemId, version: 7, barcode: '000040.01',
    });
    expect(form.open).toBe(true);
    expect(controls('panel')[0].props.dirty).toBe(false);
  });
  it('已保存条码但未返回主键时保留明确提示，拒绝再次按新建提交', async () => {
    const { controls, form } = await mount('productBarcode', true);
    controls('picker')[0].props.onChoose(row);
    controls('a-input')[0].props['onUpdate:value']('0001');
    await settle();
    const save = controls('a-button').find((el) => content(el) === '保存')!.props.onClick;
    api.postRequest.mockResolvedValueOnce({ data: null });
    expect(await save()).toBe(false);
    await settle();
    expect(form.open).toBe(true);
    expect(controls('a-alert')[0].props.message).toContain('已保存');
    expect(controls('a-input')).toHaveLength(0);
    await save();
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(resetPanel).not.toHaveBeenCalled();
  });
  it.each([{ tagPrice: '0' }, { outPrice: '0.0000' }, { costPrice: '10.50' }, { priceApprovedFlag: true }])(
    '款号入口已有可见价格或已审核时只读最新详情 %o', async (known) => {
      await mount('productPrice', false, row.itemId, undefined, { ...row, ...known });
      expect(api.getRequest).toHaveBeenCalledExactlyOnceWith('/admin/product/price/' + row.id);
    }
  );
  it.each(['productPrice', 'productSku'])('不依赖 %s 下不可见的金额和审核状态推断已定价', async (module) => {
    hidden.add(module + '.tagPrice');
    hidden.add(module + '.priceApprovedFlag');
    api.getRequest.mockResolvedValueOnce({ data: { list: [] } });
    await mount('productPrice', false, row.itemId, undefined, { ...row, tagPrice: '0', priceApprovedFlag: true });
    expect(api.getRequest).toHaveBeenCalledWith('/admin/product/price/candidates', expect.objectContaining({ id: row.id, itemId: row.itemId }));
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price/' + row.id);
  });
  it('款号入口按本款和规格精确判断首次定价，保存走新增权限', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
    const { root, controls } = await mount('productPrice', false, row.itemId);
    expect(api.getRequest).toHaveBeenCalledWith('/admin/product/price/candidates', expect.objectContaining({ id: row.id, itemId: row.itemId }));
    controls('decimal')[0].props['onUpdate:value']('1.25');
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: { ...row, version: 2, tagPrice: '1.2500' } });
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/product/price', { id: row.id, itemId: row.itemId, version: 0, tagPrice: '1.25' });
    expect(api.putRequest).not.toHaveBeenCalled();
    expect(controls('panel')[0].props.open).toBe(true);
    expect(controls('panel')[0].props.dirty).toBe(false);
    controls('decimal')[1].props['onUpdate:value']('0');
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: { ...row, version: 3, tagPrice: '1.2500', outPrice: '0', priceApprovedFlag: true } });
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/price', { id: row.id, itemId: row.itemId, version: 2, outPrice: '0' });
    expect(controls('decimal')[1].props.disabled).toBe(true);
    expect(controls('a-button').some((el) => content(el) === '保存')).toBe(false);
  });
  it('新增价格用已有规格键，金额为零也可提交', async () => {
    const { root, controls } = await mount('productPrice', true);
    controls('picker')[0].props.onChoose(row);
    controls('decimal')[0].props['onUpdate:value']('0');
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: { ...row, version: 1, tagPrice: '0' } });
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/product/price', { id: row.id, itemId: row.itemId, version: 0, tagPrice: '0' });
  });
  it.each(['wrongItem', 'readDenied', 'staleVersion'])('定价更新成功但回读 %s 时清空旧稿并阻止重放', async (failure) => {
    const { root, controls, form } = await mount('productPrice');
    controls('decimal')[0].props['onUpdate:value']('10.25');
    await settle();
    if (failure === 'readDenied') api.getRequest.mockRejectedValueOnce({ code: 30002 });
    else api.getRequest.mockResolvedValueOnce({ data: failure === 'wrongItem' ? { ...row, version: 4, itemId: '1' } : row });
    const save = controls('a-button').find((el) => content(el) === '保存')!.props.onClick;
    await click(root, '保存');
    expect(form.open).toBe(true);
    expect(controls('a-alert')[0].props.message).toContain('已保存');
    expect(controls('decimal')).toHaveLength(0);
    await save();
    expect(api.putRequest).toHaveBeenCalledOnce();
  });
  it('明细只提交已变更值，结果未知时阻止重复保存', async () => {
    api.putRequest.mockRejectedValueOnce({ code: 30004 });
    const { root, controls, reload } = await mount('productBarcode');
    controls('a-input')[0].props['onUpdate:value']('AA003');
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode', { id: row.id, itemId: row.itemId, version: 0, barcode: 'AA003' });
    expect(controls('a-button').find((item) => content(item) === '保存')?.props.disabled).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });
  it('历史原值沿用规格价格逐列权限，隐藏成本价后不输出旧金额', async () => {
    hidden.add('productPrice.costPrice');
    api.getRequest.mockResolvedValueOnce({ data: { ...row, previousPrices: [
      { changeTime: '2026-12-01 09:00', outPrice: '358.0000', costPrice: '165.2500' },
    ] } });
    const { root } = await mount('productPrice');
    expect(content(root)).toContain('改价前原值');
    expect(content(root)).toContain('出货价 358');
    expect(content(root)).not.toContain('165.25');
  });
  it('审核后的价格不允许修改，隐藏金额控件不挂载', async () => {
    hidden.add('productPrice.costPrice');
    api.getRequest.mockResolvedValueOnce({ data: { ...row, priceApprovedFlag: true } });
    const { root, controls } = await mount('productPrice');
    expect(controls('decimal')).toHaveLength(2);
    expect(controls('decimal').every((item) => item.props.disabled)).toBe(true);
    expect(content(root)).not.toContain('保存');
  });
});
  it('回读期间连续点击不重发，旧窗口的回读不能覆盖后来打开的条码', async () => {
    const { controls, form, reload } = await mount('productBarcode');
    controls('a-input')[0].props['onUpdate:value']('AA003');
    await settle();
    let resolve!: (value: unknown) => void;
    api.getRequest.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const save = controls('a-button').find((el) => content(el) === '保存')!.props.onClick;
    const pending = save();
    await settle();
    expect(form.saving).toBe(true);
    await save();
    expect(api.putRequest).toHaveBeenCalledOnce();
    controls('panel')[0].props.onClose();
    const next = { ...row, id: '111', barcode: '另一条' };
    api.getRequest.mockResolvedValueOnce({ data: next });
    await form.showModal(next);
    resolve({ data: { ...row, barcode: 'AA003', version: 2 } });
    await pending;
    await settle();
    expect(controls('a-input')[0].props.value).toBe(next.barcode);
    expect(reload).not.toHaveBeenCalled();
    expect(resetPanel).not.toHaveBeenCalled();
  });

describe('规格候选', () => {
  it('更换条码组合限定同一款号，价格新增支持按条码复核', async () => {
    const { default: Picker } = await vi.importActual<typeof import('/@/components/business/product/sku/components/variant-picker.vue')>(
      '/@/components/business/product/sku/components/variant-picker.vue'
    );
    for (const price of [false, true]) {
      const root = node('root');
      const onChoose = vi.fn();
      const app = renderer.createApp(Picker, {
        module: price ? 'productPrice' : 'productBarcode',
        subItemCode: price ? undefined : 'X1',
        original: price ? undefined : { ...row, combinationEditable: true },
        onChoose,
      });
      for (const name of ['a-alert', 'a-tag', 'a-form', 'a-form-item', 'a-input', 'a-space', 'a-row', 'a-pagination', 'a-button']) app.component(name, container(name));
      api.getRequest.mockResolvedValue({ data: { list: [{ ...row, itemColorId: '22' }], total: 1 } });
      const picker = app.mount(root) as InstanceType<typeof Picker>;
      cleanup.push(() => app.unmount());
      picker.showModal();
      await settle();
      if (price) {
        const input = all(root).find((el) => el.props.placeholder === '扫描或输入条码')!;
        expect(input.props.maxlength).toBe(150);
        const barcode = '0'.repeat(65) + 'Aa';
        input.props['onUpdate:value'](barcode);
        all(root).find((el) => el.type === 'a-form')!.props.onFinish();
        await settle();
        expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price/candidates', expect.objectContaining({ barcode }));
      } else expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/barcode/candidates', expect.objectContaining({ itemId: row.itemId, subItemCode: 'X1' }));
      const table = all(root).find((el) => el.type === 'record-table')!.props;
      table['custom-row'](table['data-source'][0]).onDblclick({ target: {} });
      await settle();
      expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ itemColorId: '22' }));
    }
  });
});
