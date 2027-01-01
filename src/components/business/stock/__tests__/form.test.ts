import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, container, content } from '/@/test-utils/renderer';
import { choices, difference, numberIssue, total, amount, exceeds, quotaTakes, salesReference, stockVariants } from '../components/detail-lines';
import Form from '/@/components/business/stock/form.vue';
import SaleQuote from '../components/sale-quote.vue';
import CountPicker from '../components/count-picker.vue';
import SalesQuotaGrid from '/@/components/business/stock/components/sales-quota-grid.vue';
import ReceiptCartons from '/@/components/business/stock/components/receipt-cartons.vue';
import { outstanding, selectedQuotas } from '/@/components/business/stock/components/sales-quotas';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { configs, type Kind } from '/@/api/business/stock/stock-api';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  warning: vi.fn(),
  confirm: vi.fn(),
  recommend: vi.fn(),
  settings: vi.fn(),
  tableReset: vi.fn(),
  resetChanges: vi.fn(),
  restore: vi.fn(),
  filtered: false,
  denied: new Set<string>(),
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/api/business/basic/warehouse-rule/warehouse-rule-api', async (importOriginal) => ({
  ...await importOriginal<typeof import('/@/api/business/basic/warehouse-rule/warehouse-rule-api')>(),
  recommendWarehouse: api.recommend,
}));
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
    canEditField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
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
      rowFields: { value: [] },
    },
    ready: { value: true },
    problem: { value: '' },
    dirty: { value: false },
    load: api.settings,
    validate: () => true,
    attach: (value: object) => value,
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ get hasQuery() { return api.filtered; }, reset: () => api.tableReset(attrs.tableId ?? attrs['table-id']) });
      return () => {
        const columns = attrs.columns as object[];
        const rows = (attrs.dataSource ?? attrs['data-source']) as object[];
        const page = (attrs.localPage ?? attrs['local-page']) as { current: number; pageSize: number } | undefined;
        const visible = page ? rows.slice((page.current - 1) * page.pageSize, page.current * page.pageSize) : rows;
        return h(
          'table',
          attrs,
          [slots.action?.(), ...visible.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column })))]
        );
      };
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ resetChanges: api.resetChanges, captureScroll: () => api.restore });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: vi.fn() })] : []);
    },
  }),
}));
vi.mock('/@/components/business/stock/components/entry-field.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('field', attrs),
  }),
}));
vi.mock('/@/components/business/stock/components/lot-picker.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('picker', attrs),
  }),
}));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({
  default: defineComponent({
    setup: (_, { attrs }) => () => h('proof-upload', attrs),
  }),
}));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('section', {}, slots.default?.()),
  }),
}));
vi.mock('@ant-design/icons-vue', () => ({ DownOutlined: () => null, UpOutlined: () => null, ImportOutlined: () => null, PlusOutlined: () => null }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('quantity', attrs),
  }),
}));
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
    component.render = new Function('Vue', rendered.code)(VueRuntime);
  }
}
renderVue(Form, '../form.vue');
renderVue(SaleQuote, '../components/sale-quote.vue');
renderVue(CountPicker, '../components/count-picker.vue');
renderVue(SalesQuotaGrid, '../components/sales-quota-grid.vue');
renderVue(ReceiptCartons, '../components/receipt-cartons.vue');

const cleanups: (() => void)[] = [];
function mount(kind: Kind) {
  const app = renderer.createApp(Form, { kind });
  app.provide(ssrContextKey, { modules: new Set() });
  app.component('a-modal', container('modal'));
  app.component('a-alert', container('alert'));
  for (const tag of [
    'a-button',
    'a-spin',
    'a-checkbox',
    'a-space',
    'a-tag',
    'a-tabs',
    'a-tab-pane',
    'a-input',
    'a-pagination',
    'a-menu-item',
    'a-form',
    'a-form-item',
    'a-radio-group',
    'a-radio-button',
    'a-row',
    'a-col',
    'a-input-number',
    'a-select',
    'a-date-picker',
    'a-descriptions',
    'a-descriptions-item',
    'a-textarea',
  ]) {
    app.component(
      tag,
      defineComponent({
        setup(_, { attrs, slots, expose }) {
          if (tag === 'a-input' || tag === 'a-textarea') expose({ focus: vi.fn() });
          return () => h(tag, attrs, slots.default?.());
        },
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
  api.denied.clear();
  api.filtered = false;
  api.recommend.mockReset().mockResolvedValue(undefined);
  api.settings.mockReset();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanups.splice(0).forEach((unmount) => unmount());
});
const item = {
  value: '999999999999999911',
  lotName: 'P-01',
  label: 'P-01',
  balance: '6.01',
  available: '4',
  eventMark: '999999999999999913',
  materialId: '999999999999999915',
  materialName: '布',
  unit: '米',
};
const kinds = Object.keys(configs) as Kind[];
const sourceItem = {
  value: '9007199254740992999',
  sourceLineName: 'XS-01#2',
  label: 'XS-01#2',
  lotId: '9007199254740992998',
  lotName: 'CP01',
  styleId: '11',
  styleName: '夹克',
  price: '100.0000000001',
  available: '2.0000000001',
  unit: '件',
};
const field = (root: ReturnType<typeof node>, name: string) => all(root).find((el) => el.type === 'field' && el.props.field === name)!.props;
async function create(kind: Kind) {
  const editor = mount(kind);
  await editor.editor.open();
  await settle();
  field(editor.root, 'warehouseId').onChange('33', { label: '原料', value: '33' });
  await settle();
  return editor;
}
async function pick(root: ReturnType<typeof node>, items: object[], button?: string) {
  const title = all(root).find((el) => el.type === 'panel')!.props.title;
  await click(root, button ?? (title.includes('成品入库单') ? '选择生产报工' : title.includes('退厂') ? '选择原厂批次' : title.includes('客户退货') ? '选择销售出库单' : '选择库存批次'));
  await settle();
  all(root)
    .find((el) => el.type === 'picker')!
    .props.onAppend(items);
  await settle();
}
describe('库存单据', () => {
  const picturedSale = {
    id: '221', version: 2, status: 'DRAFT', date: '2026-12-18', customerId: '3', warehouseId: '33',
    receiptImage: '88', receiptPreview: '/demo-inert/proof1.png', receiptImages: ['88', '89'],
    receiptPreviews: { '89': '/demo-inert/proof2.png', '88': '/demo-inert/proof1.png' },
    lines: [{ id: '9', lotId: '45', quantity: '2' }],
  };
  it('销售出库多张凭图保存时只提交整组键与版本，回读后仍在原单，摘要没有主键和预览地址', async () => {
    const { editor, root, panel } = mount('sale');
    api.getRequest.mockResolvedValueOnce({ data: picturedSale });
    await editor.open({ id: picturedSale.id });
    await settle();
    const control = () => all(root).find((el) => el.type === 'proof-upload')!.props;
    expect(control()['max-upload-size']).toBe(10);
    expect(control()['default-file-list'].map((file: { id: string }) => file.id)).toEqual(['88', '89']);
    control().onPending(true);
    control().onChange([{ id: '88' }, { id: '90', fileUrl: '/demo-inert/temporary.png' }]);
    await settle();
    expect(all(root).find((el) => el.type === 'a-button' && content(el).trim() === '保存草稿')!.props.disabled).toBe(true);
    expect(api.putRequest).not.toHaveBeenCalled();
    control().onPending(false);
    await settle();
    expect(panel().dirty).toBe(true);
    expect(panel().draft.receiptImage).toBe('已更换');
    expect(panel().draft.receiptPreviews).toBeUndefined();
    expect(panel().draft.receiptImages).toBeUndefined();
    api.putRequest.mockResolvedValueOnce({ data: picturedSale.id });
    api.getRequest.mockResolvedValueOnce({ data: {
      ...picturedSale, version: 3, receiptImages: ['88', '90'],
      receiptPreviews: { '88': '/demo-inert/proof1.png', '90': '/demo-inert/proof3.png' },
    } });
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledOnce();
    expect(api.putRequest).toHaveBeenCalledWith('/admin/stock/sale',
      { id: '221', version: 2, receiptImages: ['88', '90'] }, undefined);
    expect(editor.visible).toBe(true);
    expect(panel().draft.version).toBe(3);
    expect(panel().dirty).toBe(false);
    expect(control()['default-file-list'].map((file: { id: string }) => file.id)).toEqual(['88', '90']);
  });
  it('出库原图预览缺失时普通审核与强审均禁用，移除后若回读仍多图则锁住重提', async () => {
    const { editor, root, panel } = mount('sale');
    const row = { ...picturedSale, receiptPreviews: {}, reason: '特殊处理' };
    api.getRequest.mockResolvedValueOnce({ data: row });
    await editor.open({ id: row.id });
    await settle();
    const actions = all(root).filter((el) => el.type === 'a-button' && ['审核', '强制审核'].includes(content(el).trim()));
    expect(actions).toHaveLength(2);
    for (const action of actions) expect(action.props.disabled).toBe(true);
    const control = all(root).find((el) => el.type === 'proof-upload')!.props;
    control.onChange([{ id: '88' }]);
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: row.id });
    api.getRequest.mockResolvedValueOnce({ data: { ...row, version: 3 } });
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/stock/sale', { id: row.id, version: row.version, receiptImages: ['88'] }, undefined);
    expect(panel().title).toContain('核对保存结果');
    expect(api.putRequest).toHaveBeenCalledOnce();
  });
  it('不可见的出库凭图不能借草稿或变更摘要展示，复制新增不沿用原单图片', async () => {
    api.denied.add('stockSale.receiptImage');
    const hidden = mount('sale');
    api.getRequest.mockResolvedValueOnce({ data: picturedSale });
    await hidden.editor.open({ id: picturedSale.id });
    await settle();
    expect(all(hidden.root).some((el) => el.type === 'proof-upload')).toBe(false);
    expect(hidden.panel().draft.receiptPreview).toBeUndefined();
    expect(hidden.panel().draft.receiptImages).toBeUndefined();
    api.denied.clear();
    const copied = mount('sale');
    api.getRequest.mockResolvedValueOnce({ data: picturedSale });
    await copied.editor.open({ id: picturedSale.id, copy: true });
    await settle();
    expect(all(copied.root).find((el) => el.type === 'proof-upload')!.props['default-file-list']).toEqual([]);
    expect(copied.panel().draft.receiptImage).toBeUndefined();
  });
  // 复用该文件的内存渲染器和假上传组件，示例路径不会访问真实图片。
  it.each([
    { denied: '', upload: true, image: true },
    { denied: 'support:file:upload', upload: false, image: true },
    { denied: 'stock:selfin:update', upload: false, image: true },
    { denied: 'stock:selfin:proofApprove', upload: true, image: true },
    { denied: 'stockSelfin.receiptImage', upload: false, image: false },
  ])('成品入库已有凭图，单独移除 $denied 后重新打开原单', async ({ denied, upload, image }) => {
    const receipt = {
      id: '879', version: 4, number: 'RK-DEMO', status: 'DRAFT', warehouseId: '33',
      warehouseName: '演示成品仓', date: '2026-12-30', receiptImage: '88', receiptPreview: '/demo-inert/preview.png',
      lines: [{ id: '11', progressId: '12', progressName: 'PG-DEMO', styleId: '13', styleName: 'DEMO-STYLE', quantity: '8', unit: '件' }],
    };
    if (denied) api.denied.add(denied);
    // 故意保留带有历史信息的旧对象，不能只依赖服务端裁剪。
    api.getRequest.mockResolvedValueOnce({ data: receipt });
    const { editor, root } = mount('selfin');
    await editor.open({ id: receipt.id });
    await settle();
    expect(editor.visible).toBe(true);
    const controls = all(root).filter((el) => el.type === 'proof-upload');
    const formItems = all(root).filter((el) => el.type === 'a-form-item' && el.props.label === '入库凭图');
    expect(controls).toHaveLength(image ? 1 : 0);
    expect(formItems).toHaveLength(image ? 1 : 0);
    if (image) {
      const props = controls[0]!.props;
      expect(props['show-upload-btn']).toBe(upload);
      expect(props['default-file-list']).toEqual([expect.objectContaining({
        id: '88', fileName: '入库凭图', fileUrl: '/demo-inert/preview.png',
      })]);
    } else {
      expect(content(root)).not.toContain('入库凭图');
      expect(content(root)).not.toContain('/demo-inert/preview.png');
    }
    expect(api.getRequest.mock.calls.some((call) => /\/(?:files?|upload)\//.test(String(call[0])))).toBe(false);
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });

  it.each([
    { denied: '', approve: true, upload: true, image: true },
    { denied: 'stock:selfin:proofApprove', approve: false, upload: true, image: true },
    { denied: 'support:file:upload', approve: true, upload: false, image: true },
    { denied: 'stock:selfin:update', approve: true, upload: false, image: true },
    { denied: 'stockSelfin.receiptImage', approve: false, upload: false, image: false },
  ])('同屏核对审核按钮与上传控件互不影响，单独移除 $denied 后重开原单', async ({ denied, approve, upload, image }) => {
    if (denied) api.denied.add(denied);
    api.getRequest.mockResolvedValueOnce({
      data: {
        id: '880', version: 5, number: 'RK-DEMO-2', status: 'DRAFT', warehouseId: '33',
        warehouseName: '演示成品仓', date: '2026-12-30', receiptImage: '88', receiptPreview: '/demo-inert/preview.png',
        lines: [{ id: '11', progressId: '12', progressName: 'PG-DEMO', styleId: '13', styleName: 'DEMO-STYLE', quantity: '8', unit: '件' }],
      },
    });
    const { editor, root } = mount('selfin');
    await editor.open({ id: '880' });
    await settle();
    expect(editor.visible).toBe(true);
    const approveButtons = all(root).filter((el) => el.type === 'a-button' && content(el).trim() === '审核');
    expect(approveButtons).toHaveLength(approve ? 1 : 0);
    if (approve) {
      expect(approveButtons[0]!.props.disabled).not.toBe(true);
      expect(typeof approveButtons[0]!.props.onClick).toBe('function');
    }
    const controls = all(root).filter((el) => el.type === 'proof-upload');
    const formItems = all(root).filter((el) => el.type === 'a-form-item' && el.props.label === '入库凭图');
    expect(controls).toHaveLength(image ? 1 : 0);
    expect(formItems).toHaveLength(image ? 1 : 0);
    if (image) {
      expect(controls[0]!.props['show-upload-btn']).toBe(upload);
      expect(controls[0]!.props['default-file-list']).toEqual([expect.objectContaining({
        id: '88', fileName: '入库凭图', fileUrl: '/demo-inert/preview.png',
      })]);
    } else {
      expect(content(root)).not.toContain('入库凭图');
      expect(content(root)).not.toContain('/demo-inert/preview.png');
    }
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });

  it.each(['product:barcode:query', 'productItem.skus', 'productBarcode.itemColorId', 'stockSelfin.skuId'])(
    '成品入库仅缺 %s，禁止发起新单报工和规格候选查询',
    async (denied) => {
      api.denied.add(denied);
      const { editor, root } = mount('selfin');
      await editor.open();
      await settle();
      expect(editor.visible).toBe(false);
      expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('新建缺少字段权限'));
      expect(api.recommend).not.toHaveBeenCalled();
      expect(api.getRequest).not.toHaveBeenCalled();
      expect(all(root).some((el) => el.type === 'picker')).toBe(false);
      expect(api.postRequest).not.toHaveBeenCalled();
      expect(api.putRequest).not.toHaveBeenCalled();
    }
  );

  it('销售出库显示完整来源单号和行号，颜色尺码按可见规格去重，保留品牌与 PO', () => {
    const label = 'SO2612301406577823 · 第 12 行 · 款号甲 · 门店乙';
    expect(salesReference(label)).toBe('SO2612301406577823\n第 12 行');
    expect(salesReference('其他来源')).toBe('其他来源');
    const line = { skuId: '21', skuName: '品牌甲 · 藏青 · S', color: '藏青', size: 'S', po: 'ABC' };
    const labels = { color: '颜色', size: '尺码', po: 'PO' };
    expect(stockVariants(line, () => true, labels)).toBe('品牌甲 · 藏青 · S · PO ABC');
    expect(stockVariants(line, (key) => !['po', 'skuId'].includes(key), labels)).toBe('颜色 藏青 · 尺码 S');
    expect(stockVariants({ ...line, skuName: undefined }, () => true, labels)).toBe('PO ABC · 颜色 藏青 · 尺码 S');
  });
  it('复制成品入库重选报工后按新主键回读，二次保存沿用新版本和明细主键', async () => {
    const { editor, root, panel } = mount('selfin');
    const id = '900719925474099305';
    const line = { id: '998', progressId: item.value, styleId: '30', skuId: '911', quantity: '4', binId: '11' };
    const saved = { id, version: 3, status: 'DRAFT', date: '2026-12-30', number: 'RK001', warehouseId: '33', lines: [line] };
    api.getRequest.mockResolvedValueOnce({ data: { ...saved, id: '22', status: 'POSTED' } });
    await editor.open({ id: '22', copy: true });
    await settle();
    await pick(root, [{ value: item.value, label: 'JG-021', styleId: '30', styleName: '工作服', color: '红', unit: '件', take: '4' }]);
    field(root, 'binId').onChange('11', { label: 'A01' });
    field(root, 'skuId').onChange('911', { label: '品牌甲 / 红' });
    await settle();
    const table = all(root).find((el) => el.type === 'table')!.props;
    (table.rowSelection ?? table['row-selection']).onChange([(table.rowKey ?? table['row-key'])(panel().draft.lines[0])]);
    api.postRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: saved });
    await click(root, '保存草稿');
    expect(editor.visible).toBe(true);
    expect(panel().title).toContain('RK001');
    expect(panel().draft).toMatchObject(saved);
    expect(panel().dirty).toBe(false);
    expect(api.settings).toHaveBeenLastCalledWith(id, 3, false, undefined, undefined, true);
    const refreshed = all(root).find((el) => el.type === 'table')!.props;
    expect((refreshed.rowSelection ?? refreshed['row-selection']).selectedRowKeys).toEqual(['998']);
    field(root, 'quantity').onChange('3');
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: { ...saved, version: 4, lines: [{ ...line, quantity: '3' }] } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.putRequest).toHaveBeenCalledWith('/admin/stock/selfin', { id, version: 3, lines: [{ id: '998', quantity: '3' }] }, undefined);
    expect(panel().draft.version).toBe(4);
    expect(panel().dirty).toBe(false);
    expect(api.restore).toHaveBeenCalledTimes(2);
    expect(api.resetChanges).toHaveBeenCalledTimes(2);
  });
  it('成品入库保存后读取失败，保留遮挡并仅重读同一单据，恢复后沿用新版本', async () => {
    const { editor, root, panel } = mount('selfin');
    const id = '900719925474099305';
    const line = { id: '998', progressId: item.value, styleId: '30', skuId: '911', quantity: '4', binId: '11' };
    const saved = { id, version: 3, status: 'DRAFT', date: '2026-12-30', number: 'RK001', warehouseId: '33', lines: [line] };
    api.getRequest.mockResolvedValueOnce({ data: saved });
    await editor.open({ id });
    await settle();
    field(root, 'quantity').onChange('3');
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockRejectedValueOnce(new Error('detail'));
    await click(root, '保存草稿');
    expect(panel().title).toContain('核对保存结果');
    expect(content(root)).not.toContain('保存草稿');
    api.getRequest.mockResolvedValueOnce({ data: { ...saved, version: 4, lines: [{ ...line, quantity: '3' }] } });
    await click(root, '重试读取');
    expect(editor.visible).toBe(true);
    expect(panel().draft).toMatchObject({ id, version: 4 });
    expect(panel().dirty).toBe(false);
    expect(content(root)).not.toContain('重试读取');
    expect(api.putRequest).toHaveBeenCalledOnce();
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.settings).toHaveBeenLastCalledWith(id, 4, false, undefined, undefined, true);
  });
  it.each(['未返回编号', '读取失败', '版本未更新', '返回其他单据', '扩展读取失败'])('%s时提示已保存，禁止重复发送和使用旧版本', async (reason) => {
    const { editor, root, panel } = mount('sale');
    const data = { id: '22', version: 2, status: 'DRAFT', date: '2026-12-18', customerId: '3', warehouseId: '33',
      lines: [{ id: '9', lotId: '45', quantity: '2' }] };
    api.getRequest.mockResolvedValueOnce({ data });
    await editor.open({ id: data.id });
    await settle();
    field(root, 'quantity').onChange('3');
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: reason === '未返回编号' ? undefined : data.id });
    if (reason === '读取失败') api.getRequest.mockRejectedValueOnce(new Error('无法访问'));
    else if (reason !== '未返回编号') api.getRequest.mockResolvedValueOnce({
      data: { ...data, version: reason === '版本未更新' ? 2 : 3, id: reason === '返回其他单据' ? '101' : data.id },
    });
    if (reason === '扩展读取失败') api.settings.mockRejectedValueOnce(new Error('未能加载'));
    const save = all(root).find(el => el.props.onClick && content(el).trim() === '保存草稿')!.props.onClick;
    await save();
    await settle();
    expect(editor.visible).toBe(true);
    expect(panel().title).toContain('核对保存结果');
    if (reason === '未返回编号') expect(content(root)).not.toContain('重试读取');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('已保存'));
    expect(all(root).some(el => el.type === 'field')).toBe(false);
    await save();
    expect(api.putRequest).toHaveBeenCalledOnce();
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.resetChanges).not.toHaveBeenCalled();
  });
  it('销售出库草稿允许不传或最多十张凭图，撤回上传权限后不再展示上传入口', async () => {
    const { editor, root } = mount('sale');
    await editor.open();
    await settle();
    const uploader = all(root).find((el) => el.type === 'proof-upload')!;
    expect(uploader.props['max-upload-size']).toBe(10);
    expect(uploader.props['default-file-list']).toEqual([]);
    expect(uploader.props['show-upload-btn']).toBe(true);
    expect(all(root).some((el) => el.type === 'a-form-item' && el.props.label === '出库凭图' && !el.props.required)).toBe(true);
    api.denied.add('support:file:upload');
    const other = mount('sale');
    await other.editor.open();
    await settle();
    expect(all(other.root).find((el) => el.type === 'proof-upload')?.props['show-upload-btn']).toBe(false);
  });
  it('订单配货按勾选顺序截取批次余量，保留手填量，支持十位小数', () => {
    const rows = [{ ...item, available: '2' }, { ...item, take: '1' }, { ...item }, { ...item }];
    const takes = quotaTakes(rows, '3.0000000001');
    expect([...takes]).toEqual([[rows[0], '2'], [rows[2], '0.0000000001']]);
    expect(quotaTakes(rows, '1').size).toBe(0);
  });
  const transfer = { salesOrderId: '124', version: 2, lineIds: ['920000000000000001'] };
  const order = { id: transfer.salesOrderId, status: 'APPROVED', number: 'XS-02', version: transfer.version, customerId: '205', customerName: '甲' };
  const quota = { id: transfer.lineIds[0], po: '海外', skuId: '802', styleCode: 'K1', available: '2.0000000001' };
  const second = { ...quota, id: '920000000000000002', po: '直营', available: '3' };
  async function openQuotas() {
    const editor = mount('allocate');
    api.getRequest.mockResolvedValueOnce({ data: { ...order, lines: [second, quota] } }).mockResolvedValueOnce({ data: [quota, second] });
    await editor.editor.open({ sales: { ...transfer, lineIds: [quota.id, second.id] } });
    await settle();
    field(editor.root, 'warehouseId').onChange('33', { label: '成品仓', value: '33' });
    await settle();
    const table = () => all(editor.root).find((el) => el.type === 'table' &&
      (el.props.tableId ?? el.props['table-id']) === TABLE_ID_CONST.BUSINESS.SALES_ALLOCATION_QUOTAS)!.props;
    const rows = () => table().dataSource ?? table()['data-source'];
    const select = (index: number) => (table().customRow ?? table()['custom-row'])(rows()[index], index);
    return { ...editor, table, rows, select };
  }
  it('订单原行整表可比较，同规格不同 PO 分开累计，多批填量和超配定位不受表头筛选影响', async () => {
    const { root, panel, table, rows, select } = await openQuotas();
    expect(rows()).toMatchObject([{ lineNo: 2, po: '海外', remaining: quota.available }, { lineNo: 1, po: '直营', remaining: '3' }]);
    expect(content(root)).toContain('已配齐 0 行');
    expect(select(0)['aria-current']).toBe(true);
    const detail = all(root).find((el) => el.type === 'table' &&
      (el.props.tableId ?? el.props['table-id']) === TABLE_ID_CONST.STOCK_LINES.allocate)!.props;
    expect(detail.columns.slice(1, 4).map((column: { dataIndex: string }) => column.dataIndex)).toEqual(['salesLineId', 'lotId', 'quantity']);
    const lot = { styleId: '28', po: '海外', skuId: quota.skuId, value: '891', label: 'CP1', take: '2' };
    await pick(root, [lot, { ...lot, value: '892', take: '0.0000000001' }]);
    expect(rows()[0]).toMatchObject({ assigned: quota.available, remaining: '0' });
    expect(content(root)).toContain('已配齐 1 行');
    table().onLocalRows([rows()[1]]);
    await settle();
    expect(content(root)).toContain('请先在上表选择');
    expect(all(root).find((el) => content(el) === '选择库存批次' && el.type === 'a-button')!.props.disabled).toBe(true);
    select(1).onDblclick({});
    await settle();
    const picker = all(root).find((el) => el.type === 'picker')!.props;
    expect(picker['sales-po'] ?? picker.salesPo).toBe(second.po);
    expect(picker.quota).toBe('3');
    picker.onAppend([lot]);
    expect(panel().draft.lines).toHaveLength(2);
    picker.onAppend([{ ...lot, value: '893', po: second.po }]);
    await settle();
    expect(rows()[1]).toMatchObject({ assigned: '2', remaining: '1' });
    panel().draft.lines[1].quantity = '0.0000000002';
    await settle();
    expect(content(root)).toContain('超配 1 行');
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(select(0)['aria-current']).toBe(true);
    expect(api.tableReset).toHaveBeenCalledWith(TABLE_ID_CONST.BUSINESS.SALES_ALLOCATION_QUOTAS);
    panel().draft.lines[1].quantity = '0.0000000001';
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([
      { salesLineId: quota.id, lotId: '891', quantity: '2' },
      { salesLineId: quota.id, lotId: '892', quantity: '0.0000000001' },
      { salesLineId: second.id, lotId: '893', quantity: '2' },
    ]);
  });
  it('额度按主键计算，保留二十六位整数及十位小数，空数量不会误报配齐', () => {
    const max = { ...quota, available: '99999999999999999999999999.0000000001' };
    const selected = selectedQuotas(transfer, order, [max], () => '款号1')!;
    expect(outstanding(selected, [
      { salesLineId: quota.id, quantity: '99999999999999999999999999' },
      { salesLineId: quota.id }, { salesLineId: second.id, quantity: '2' },
    ])[0]).toMatchObject({ assigned: '99999999999999999999999999', remaining: '0.0000000001', incomplete: true });
  });
  it('取批期间不能切换订单行，撤销 PO 权限后不能向草稿带入批次', async () => {
    const { root, panel, select } = await openQuotas();
    select(1).onClick({ detail: 1 });
    await settle();
    await click(root, '选择库存批次');
    select(0).onClick({ detail: 1 });
    await settle();
    expect(select(1)['aria-current']).toBe(true);
    api.denied.add('salesOrder.po');
    all(root).find((el) => el.type === 'picker')!.props.onAppend([{ styleId: '28', skuId: second.skuId, value: '891', po: second.po, take: '1' }]);
    expect(panel().draft.lines).toHaveLength(0);
  });
  it('回车按原行选批，权限变化后不提交包含旧来源的草稿', async () => {
    const { root, select } = await openQuotas();
    const event = { key: 'Enter', preventDefault: vi.fn() };
    select(1).onKeydown(event);
    await settle();
    expect(event.preventDefault).toHaveBeenCalledOnce();
    const picker = all(root).find((el) => el.type === 'picker')!.props;
    expect(picker['sales-po'] ?? picker.salesPo).toBe(second.po);
    picker.onAppend([{ styleId: '28', skuId: second.skuId, value: '891', po: second.po, take: '1' }]);
    await settle();
    api.denied.add('salesOrder.po');
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('转配货权限已变化'));
  });
  it('满 500 行的订单按原始行号定位，重排和同规格不串行，重复选行整批不带入', () => {
    const lines = Array.from({ length: 500 }, (_, index) => ({ ...quota, id: '920000000000000' + index }));
    const doc = { ...order, lines };
    const reversed = [...lines].reverse();
    const input = { ...transfer, lineIds: reversed.map((line) => line.id) };
    const selected = selectedQuotas(input, doc, reversed, (line) => line.styleCode!)!;
    const result = outstanding(selected, [{ salesLineId: lines[499].id, quantity: '2' }]);
    expect(result).toHaveLength(500);
    expect(result[0]).toMatchObject({ lineNo: 500, remaining: '0.0000000001' });
    expect(result[499]).toMatchObject({ lineNo: 1, remaining: quota.available });
    expect(selectedQuotas({ ...input, lineIds: [lines[0].id, lines[0].id] }, doc, lines, () => '款号')).toBeUndefined();
  });
  it('销售订单转配货锁定客户和规格，拆批累计限量，只提交主键及数量', async () => {
    const { editor, root, panel } = mount('allocate');
    api.getRequest.mockResolvedValueOnce({ data: { ...order, lines: [{ id: '708' }, quota] } }).mockResolvedValueOnce({ data: [quota] });
    await editor.open({ sales: transfer });
    await settle();
    expect(panel().draft.customerId).toBe(order.customerId);
    field(root, 'customerId').onChange('999');
    expect(panel().draft.customerId).toBe(order.customerId);
    field(root, 'warehouseId').onChange('33', { label: '成品仓', value: '33' });
    await settle();
    const lot = { styleId: '28', styleName: '风衣', po: '海外', skuId: quota.skuId, skuName: '甲 · 大码', value: '891', label: 'CP1', take: '1' };
    await pick(root, [{ ...lot, skuId: '803' }]);
    expect(panel().draft.lines).toHaveLength(0);
    const picker = all(root).find((el) => el.type === 'picker')!.props;
    expect(picker['sku-id'] ?? picker.skuId).toBe(quota.skuId);
    picker.onAppend([{ ...lot, po: '直营' }]);
    expect(panel().draft.lines).toHaveLength(0);
    picker.onAppend([lot, { ...lot, value: '892', take: '1.0000000002' }]);
    expect(panel().draft.lines).toHaveLength(0);
    picker.onAppend([lot, { ...lot, value: '892', take: '1.0000000001' }]);
    await settle();
    expect(field(root, 'salesLineId').readonly).toBe(true);
    expect(panel().draft.lines[0].salesLineName).toContain('第 2 行');
    panel().draft.lines[1].quantity = '1.0000000002';
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    panel().draft.lines[1].quantity = '1.0000000001';
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([
      { salesLineId: quota.id, lotId: '891', quantity: '1' },
      { salesLineId: quota.id, lotId: '892', quantity: '1.0000000001' },
    ]);
  });
  it.each(['sales:order:transfer', 'stock:allocate:transfer', 'salesOrder.available', 'stockAllocateCreate.salesLineId', 'productBarcode.itemId', 'stockFinished.skuId'])('缺少 %s 不读取来源', async (right) => {
    api.denied.add(right);
    const { editor } = mount('allocate');
    await editor.open({ sales: transfer });
    expect(api.getRequest).not.toHaveBeenCalled();
    expect(editor.visible).toBe(false);
  });
  it('订单版本过期时停止转单，不打开部分有效的配货草稿', async () => {
    const { editor } = mount('allocate');
    api.getRequest.mockResolvedValueOnce({ data: order }).mockResolvedValueOnce({ data: [quota] });
    await editor.open({ sales: { ...transfer, version: 1 } });
    expect(editor.visible).toBe(false);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('版本'));
  });
  it.each(['sale', 'salereturn'] as const)('%s 批转时取实时余量，待人工确认保存，保留十位小数与长主键', async (kind) => {
    const { root, editor, panel } = mount(kind);
    const source = { status: 'POSTED', customerId: '12', warehouseId: '33', customerName: '客户甲', warehouseName: '成品仓' };
    const next = { ...sourceItem, value: '9007199254740993101', available: '3' };
    api.getRequest.mockResolvedValueOnce({ data: [sourceItem, next] });
    await editor.open({ sources: [{ ...source, id: item.value }, { ...source, id: '9' }] });
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith('/admin/stock/' + kind + '/options/sourceLineId',
      expect.objectContaining({ sourceDocumentIds: item.value + ',9', parent: '12', warehouseId: '33' }));
    expect(api.recommend).not.toHaveBeenCalled();
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(panel().draft.lines[0]).toMatchObject({ sourceLineId: sourceItem.value, lotId: sourceItem.lotId, quantity: sourceItem.available });
    expect(panel().draft.lines[0].price).toBe(kind === 'sale' ? undefined : sourceItem.price);
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([sourceItem, next].map((r) => ({
      sourceLineId: r.value, quantity: r.available, ...(kind === 'sale' ? { lotId: r.lotId } : {}),
    })));
  });
  const pricedLot = { ...sourceItem, skuId: '802', skuName: '品牌乙', po: 'PO-2', color: '藏蓝', size: 'M', take: '1' };
  const saleLink = { value: '9007199254740993111', salesOrderId: '981', label: 'XS-22 · 第3行', skuId: '802', salesOrderPrice: '19.0000000001' };
  async function directSale() {
    const view = await create('sale');
    field(view.root, 'customerId').onChange('12', { label: '样例客户' });
    await pick(view.root, [pricedLot]);
    field(view.root, 'salesLineId').onChange(saleLink.value, saleLink);
    await settle();
    return view;
  }
  it('直销选中真实销售行后仅展示参考价，采用后换行清空带入价，手工价保留', async () => {
    const { root, panel } = await directSale();
    const line = () => panel().draft.lines[0];
    expect(content(root)).toContain('来源销售单价');
    expect(line().price).toBeUndefined();
    await click(root, '采用销售单价');
    expect(line().price).toBe(saleLink.salesOrderPrice);
    const other = { ...saleLink, value: '9007199254740993222', salesOrderPrice: '0', salesOrderPo: 'PO-2' };
    field(root, 'salesLineId').onChange(other.value, { ...other, salesOrderPo: 'PO-1' });
    expect(line().salesLineId).toBe(saleLink.value);
    expect(line().price).toBe(saleLink.salesOrderPrice);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('PO 不一致'));
    field(root, 'salesLineId').onChange(other.value, other);
    await settle();
    expect(line().price).toBeUndefined();
    await click(root, '采用销售单价');
    expect(line().price).toBe('0');
    field(root, 'price').onChange('88.9');
    field(root, 'salesLineId').onChange(undefined);
    await settle();
    expect(line().price).toBe('88.9');
    expect(content(root)).not.toContain('来源销售单价');
  });
  it('重新打开直销单时保留实际价，改绑无价来源后不重用历史参考价', async () => {
    const { root, editor, panel } = mount('sale');
    api.getRequest.mockResolvedValueOnce({
      data: {
        id: '702', version: 9, status: 'DRAFT', customerId: '12', warehouseId: '33',
        lines: [{
          id: '703', lotId: '901', styleId: '11', skuId: '802', po: 'PO-2', price: '9.9', quantity: '1',
          salesLineId: saleLink.value, salesLineName: saleLink.label, salesOrderId: saleLink.salesOrderId, salesOrderPrice: saleLink.salesOrderPrice,
        }],
      },
    });
    await editor.open({ id: '702' });
    await settle();
    expect(content(root)).toContain('来源销售单价');
    expect(panel().draft.lines[0].price).toBe('9.9');
    field(root, 'salesLineId').onChange('718', { ...saleLink, value: '718', salesOrderPrice: undefined });
    await settle();
    expect(content(root)).not.toContain('来源销售单价');
    expect(panel().draft.lines[0].price).toBe('9.9');
  });
  it('配货承接的实际出库价单独确认，保存体没有来源价、销售行或间接主键', async () => {
    const { root, panel } = await create('sale');
    field(root, 'customerId').onChange('12', { label: '样例客户' });
    await settle();
    await pick(root, [{ ...pricedLot, sourceDocumentId: '33', salesOrderPrice: '18.0000000001' }], '选择配货单');
    expect(content(root)).toContain('来源销售单价');
    field(root, 'price').onChange('0');
    await settle();
    await click(root, '采用销售单价');
    expect(panel().draft.lines[0].price).toBe('0');
    const confirm = api.confirm.mock.calls[0][0];
    expect(confirm.title).toContain('替换已填出库单价');
    confirm.onOk();
    confirm.afterClose();
    await settle();
    expect(panel().draft.lines[0].price).toBe('18.0000000001');
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([
      { sourceLineId: pricedLot.value, lotId: pricedLot.lotId, quantity: '1', price: '18.0000000001' },
    ]);
  });
  it.each(['sales:order:query', 'salesOrder.price', 'salesOrder.po', 'stockSale.price', 'stockSale.salesLineId', 'productBarcode.itemId'])(
    '确认前撤销 %s 时拒绝替换，不更改已录的出库价', async (permission) => {
      const { root, panel } = await directSale();
      field(root, 'price').onChange('7.2');
      await settle();
      await click(root, '采用销售单价');
      api.denied.add(permission);
      api.confirm.mock.calls[0][0].onOk();
      expect(panel().draft.lines[0].price).toBe('7.2');
      expect(api.postRequest).not.toHaveBeenCalled();
    });
  it('确认期间切换到同规格另一销售行，拒绝迟到的替换', async () => {
    const { root, panel } = await directSale();
    field(root, 'price').onChange('5');
    await settle();
    await click(root, '采用销售单价');
    field(root, 'salesLineId').onChange('788', { ...saleLink, value: '788' });
    api.confirm.mock.calls[0][0].onOk();
    expect(panel().draft.lines[0].price).toBe('5');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('重新核对销售单价'));
  });
  it('客户退货只带出库原价，配货销售来源撤权后也不展示参考价', async () => {
    for (const kind of ['salereturn', 'sale'] as const) {
      const { root, panel } = await create(kind);
      if (kind === 'sale') api.denied.add('stockAllocate.salesLineId');
      field(root, 'customerId').onChange('12', { label: '样例客户' });
      await settle();
      await pick(root, [{ ...pricedLot, sourceDocumentId: '33', salesOrderPrice: '18' }], kind === 'sale' ? '选择配货单' : '选择销售出库单');
      expect(content(root)).not.toContain('来源销售单价');
      expect(panel().draft.lines[0].price).toBe(kind === 'salereturn' ? pricedLot.price : undefined);
    }
  });
  it('已分规格的销售查价只保留精确匹配，不跨品牌套价', async () => {
    const { root } = await create('sale');
    field(root, 'customerId').onChange('12', { label: '样例客户' });
    await pick(root, [{ ...sourceItem, skuId: '802', skuName: '品牌乙', color: '藏蓝', size: 'M', take: '1' }]);
    const sku = { itemId: sourceItem.styleId, colorName: '藏蓝', sizeName: 'M', skuId: '802', skuVersion: 0 };
    const other = { ...sku, skuId: '801' };
    api.getRequest.mockResolvedValueOnce({ data: { list: [other, sku], total: 1 } });
    await click(root, '选用价格');
    await settle();
    const table = all(root).find((n) => n.type === 'table' && (n.props['row-key'] ?? n.props.rowKey) === 'skuId')!.props;
    expect(table['data-source'] ?? table.dataSource).toEqual([sku]);
    await (table['row-selection'] ?? table.rowSelection).onSelect(other);
    expect(api.getRequest).toHaveBeenCalledTimes(1);
    expect(api.getRequest).toHaveBeenCalledWith('/admin/product/customer-price/sku/page',
      expect.objectContaining({ itemId: sourceItem.styleId, skuId: '802', colorName: '藏蓝', sizeName: 'M', pageNum: 1 }));
    api.getRequest.mockResolvedValueOnce({ data: { list: [], total: 0 } });
    const headerSort = { field: 'brandName', asc: true };
    const headerFilters = [{ field: 'subItemCode', value: 'A' }];
    Object.assign(table.query, { headerFilters, headerSort });
    await table.onQueryChange();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/customer-price/sku/page',
      expect.objectContaining({ skuId: '802', headerFilters, headerSort, pageNum: 1 }));
  });
  it('多品牌同色码不默认取首条，手动选中并确认后才能替换原销售单价零', async () => {
    const { root, panel } = await create('sale');
    field(root, 'customerId').onChange('12', { label: '样例客户' });
    await pick(root, [{ ...sourceItem, color: '藏蓝', size: 'M', take: '1' }]);
    field(root, 'price').onChange('0');
    const sku = { itemId: sourceItem.styleId, colorName: '藏蓝', sizeName: 'M', skuId: '99999999999900011', skuVersion: 0 };
    const other = { ...sku, skuId: '99999999999900012' };
    api.getRequest.mockResolvedValueOnce({ data: { list: [sku, other, { ...sku, colorName: '粉色' }], total: 3 } })
      .mockResolvedValueOnce({ data: { skuId: sku.skuId, skuVersion: 1, price: '188.00', source: 'tier' } })
      .mockResolvedValueOnce({ data: { skuId: other.skuId, skuVersion: 0, price: '199.01', source: 'customer' } });
    await click(root, '选用价格');
    expect(api.getRequest).toHaveBeenCalledTimes(1);
    const table = () => all(root).find((n) => n.type === 'table' && (n.props['row-key'] ?? n.props.rowKey) === 'skuId')!.props;
    expect(table()['data-source'] ?? table().dataSource).toHaveLength(2);
    await (table()['custom-row'] ?? table().customRow)(sku).onClick();
    await settle();
    expect(content(root)).toContain('刷新规格');
    expect(content(root)).not.toContain('确认替换单价');
    expect(panel().draft.lines[0].price).toBe('0');
    await (table()['row-selection'] ?? table().rowSelection).onSelect(other);
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/customer-price/quote',
      { skuId: other.skuId, skuVersion: 0, customerId: '12', effectiveDate: panel().draft.date });
    expect(panel().draft.lines[0].price).toBe('0');
    await click(root, '确认替换单价');
    expect(panel().draft.lines[0].price).toBe('199.01');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it.each(kinds)('%s 空列表可新建，未填仓库时拒绝提交', async (kind) => {
    const { editor, root } = mount(kind);
    await editor.open();
    await settle();
    expect(editor.visible).toBe(true);
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalled();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('安全库存按授权物料规格条码带入色号和规格，不提交派生条码或卷号', async () => {
    const { root, panel } = await create('safety');
    await click(root, '添加明细');
    field(root, 'materialId').onChange(item.materialId, { label: item.materialName, materialType: 'fabric', unit: item.unit });
    field(root, 'quantity').onChange('10');
    await settle();
    field(root, 'materialBarcode').onChange('BAD', { materialId: '5', colorCode: 'X', spec: '70' });
    expect(panel().draft.lines[0].materialBarcode).toBeUndefined();
    field(root, 'materialBarcode').onChange('BC01', { materialId: item.materialId, colorCode: 'NV', spec: '60' });
    await settle();
    expect(panel().draft.lines[0]).toMatchObject({ materialBarcode: 'BC01', color: 'NV', spec: '60' });
    field(root, 'spec').onChange('61');
    await settle();
    expect(panel().draft.lines[0].materialBarcode).toBeUndefined();
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([{ materialId: item.materialId, quantity: '10', color: 'NV', spec: '61' }]);
  });
  it('其他出库按框取批，保留逐批数量，重复扫码不得追加', async () => {
    const { root, panel } = await create('otherout');
    const options = [
      { ...item, materialType: 'accessory', balance: '2.0000000001', available: '2.0000000001' },
      { ...item, materialType: 'accessory', value: '332', balance: '3', available: '3' },
    ];
    for (let i = 0; i < 2; i++) {
      api.getRequest.mockResolvedValueOnce({ data: options });
      const scanner = all(root).find((el) => el.type === 'a-input' && el.props.placeholder === '扫描辅料框码')!.props;
      scanner['onUpdate:value']('0007');
      scanner.onPressEnter();
      await settle();
      expect(panel().draft.lines).toMatchObject([{ lotId: item.value, quantity: '2.0000000001' }, { lotId: '332', quantity: '3' }]);
    }
    expect(api.getRequest).toHaveBeenCalledWith('/admin/stock/frame/lots', { warehouseId: '33', frameCode: '0007' });
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('重复批次'));
  });
  it('调拨粘贴多码保留前导零与大小写，按输入顺序逐行绑定，失败不留半批', async () => {
    const { root, panel } = await create('transfer');
    const source = { ...item, materialType: 'fabric', available: '2.0000000001' };
    const scanner = all(root).find((el) => el.props['aria-label'] === '入库条码')!.props;
    const preventDefault = vi.fn();
    scanner.onPaste({ preventDefault, clipboardData: { getData: () => '000a\r\n000A\n' } });
    await settle();
    expect(preventDefault).toHaveBeenCalledTimes(1);
    const input = () => all(root).find((el) => el.type === 'a-textarea' && el.props['aria-label'] === '批量扫码')!.props;
    api.postRequest.mockResolvedValueOnce({ data: [[source], [source]] });
    await click(root, '扫码调拨');
    await settle();
    expect(api.postRequest).toHaveBeenCalledWith('/admin/stock/transfer/scan-previews', { warehouseId: '33', codes: ['000a', '000A'] });
    expect(panel().draft.lines ?? []).toHaveLength(0);
    expect(input().value).toContain('000a');
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenLastCalledWith(expect.stringContaining('清空待处理'));
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    api.postRequest.mockResolvedValueOnce({ data: [[source], [{ ...source, value: '332', available: '1' }]] });
    await click(root, '扫码调拨');
    await settle();
    expect(panel().draft.lines).toMatchObject([
      { lotId: item.value, scanCode: '000a', quantity: '2.0000000001' },
      { lotId: '332', scanCode: '000A', quantity: '1' },
    ]);
    expect(input().value).toBe('');
  });
  it.each(['transfer', 'otherout'] as const)('%s 按多框展开，拒绝重复码及超量框，整批只查一次', async (kind) => {
    const { root, panel } = await create(kind);
    const toggle = (name: string) => all(root).find((el) => el.type === 'a-checkbox' && content(el).includes(name))!.props['onUpdate:checked'](true);
    if (kind === 'transfer') toggle('按框码');
    toggle('批量扫码');
    await settle();
    const scan = async (input: string) => {
      all(root).find((el) => el.type === 'a-textarea' && el.props['aria-label'] === '批量扫码')!.props['onUpdate:value'](input);
      await settle();
      await click(root, kind === 'transfer' ? '扫码调拨' : '整框取批');
      await settle();
    };
    await scan('A\nA');
    await scan(Array.from({ length: 51 }, (_, i) => 'A' + i).join('\n'));
    await scan('A\tB');
    expect(api.postRequest).not.toHaveBeenCalled();
    const frameLot = { ...item, materialType: 'accessory', balance: '1', available: '1' };
    api.postRequest.mockResolvedValueOnce({ data: [[frameLot, { ...frameLot, value: '2' }], [{ ...frameLot, value: '3' }]] });
    await scan('F01\nF02');
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.postRequest).toHaveBeenCalledWith('/admin/stock/' + kind + '/frame-previews', { warehouseId: '33', codes: ['F01', 'F02'] });
    expect(panel().draft.lines).toMatchObject([{ lotId: item.value }, { lotId: '2' }, { lotId: '3' }]);
    expect(panel().draft.lines.map((row: { scanCode?: string }) => row.scanCode))
      .toEqual(kind === 'transfer' ? ['框#F01', '框#F01', '框#F02'] : [undefined, undefined, undefined]);
  });
  it('调拨扫码查询期间撤权，整批不得带回草稿', async () => {
    const { root, panel } = await create('transfer');
    const scanner = all(root).find((el) => el.props['aria-label'] === '入库条码')!.props;
    scanner['onUpdate:value']('0007');
    api.getRequest.mockImplementationOnce(async () => {
      api.denied.add('stock:transfer:scan');
      return { data: [{ ...item, materialType: 'fabric' }] };
    });
    await scanner.onPressEnter();
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith('/admin/stock/transfer/options/lotId', expect.objectContaining({ materialCode: '0007' }));
    expect(panel().draft.lines ?? []).toHaveLength(0);
  });
  it('明确勾选发码才能提交空码，服务端生成，不重复提交客户端编号', async () => {
    const { root } = await create('frame');
    field(root, 'frameCode').onChange('0009');
    await pick(root, [{ ...item, materialType: 'accessory', take: '2.7' }]);
    await settle();
    const checkbox = all(root).find((el) => el.type === 'a-checkbox' && content(el).includes('批量发码'))!;
    checkbox.props['onUpdate:checked'](true);
    await settle();
    api.postRequest.mockResolvedValueOnce({ data: '843' });
    api.getRequest.mockResolvedValueOnce({ data: { id: '843', version: 1, status: 'DRAFT', frameCode: '0009',
      lines: [{ id: '844', lotId: item.value, quantity: '2.7', barcode: 'R-009' }] } });
    await click(root, '保存草稿');
    expect(api.warning).not.toHaveBeenCalled();
    expect(api.postRequest.mock.calls[0][1]).toMatchObject({
      frameCode: '0009', generateCodes: true, lines: [{ lotId: item.value, quantity: '2.7' }],
    });
  });
  it('缺少发码权限时隐藏入口且空码不能保存', async () => {
    api.denied.add('stock:frame:generate');
    const { root } = await create('frame');
    await pick(root, [{ ...item, materialType: 'accessory', take: '2.7' }]);
    await settle();
    expect(content(root)).not.toContain('批量发码');
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('唯一码'));
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it.each(kinds)('%s 新增只提交授权的业务数据，批次快照只向盘点提交', async (kind) => {
    const { root, panel, editor } = await create(kind);
    const values: Record<string, string> = { reason: '复核', customerId: '2', factoryId: '75', targetWarehouseId: '34' };
    for (const key of configs[kind].headers) if (values[key]) field(root, key).onChange(values[key]);
    await settle();
    const quantity = configs[kind].stocktake || kind === 'safety' ? '0' : kind === 'adjust' ? '-2.0000000001' : '3.1';
    const patch: Record<string, string> = { quantity };
    if (kind === 'selfin') {
      await pick(root, [{ value: item.value, label: 'JG-01', styleId: '100', styleName: '风衣', color: '蓝', unit: '件', take: quantity }]);
      field(root, 'binId').onChange('007', { label: '成品货位', value: '007' });
      field(root, 'skuId').onChange('902', { value: '902', label: '品牌甲 / 蓝' });
      patch.skuId = '902';
      patch.progressId = item.value;
      patch.binId = '007';
      expect(panel().draft.lines[0]).toMatchObject({ progressName: 'JG-01', styleName: '风衣', color: '蓝' });
      expect(field(root, 'progressId').readonly).toBe(true);
    } else if (kind === 'salereturn') {
      await pick(root, [{ ...sourceItem, available: '4', take: quantity }]);
      patch.sourceLineId = sourceItem.value;
      expect(panel().draft.lines[0]).toMatchObject({ lotId: sourceItem.lotId, price: sourceItem.price, sourceLineName: sourceItem.sourceLineName });
      for (const key of ['lotId', 'sourceLineId', 'price']) expect(field(root, key).readonly).toBe(true);
    } else if (configs[kind].pick) {
      await pick(root, [{ ...(configs[kind].finishedOnly ? { ...sourceItem, value: item.value } : item), take: quantity }]);
      patch.lotId = item.value;
      if (kind === 'roll' || kind === 'frame') {
        field(root, 'barcode').onChange('R1');
        patch.barcode = 'R1';
      }
      if (configs[kind].stocktake) patch.eventMark = item.eventMark;
    } else {
      await click(root, '添加明细');
      field(root, 'materialId').onChange(item.materialId, { label: item.materialName, unit: item.unit });
      field(root, 'quantity').onChange(quantity);
      patch.materialId = item.materialId;
    }
    await settle();
    expect(panel().draft.lines[0].quantity).toBe(quantity);
    const saved = { ...panel().draft, id: '900719925474099305', version: 1, number: 'RK0001', status: 'DRAFT',
      lines: [{ ...panel().draft.lines[0], id: '901' }] };
    api.postRequest.mockResolvedValueOnce({ data: saved.id });
    api.getRequest.mockResolvedValueOnce({ data: saved });
    await click(root, '保存草稿');
    expect(api.warning).not.toHaveBeenCalled();
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([patch]);
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/' + saved.id);
    expect(api.settings).toHaveBeenLastCalledWith(saved.id, 1, false, undefined, undefined, true);
    expect(editor.visible).toBe(true);
    expect(panel().draft).toMatchObject({ id: saved.id, version: 1, lines: [{ id: '901' }] });
    expect(panel().dirty).toBe(false);
    expect(api.resetChanges).toHaveBeenCalledOnce();
  });
  it('盘点清单从单行扫码自动切换，整批取回，已选或无效批次不部分追加', async () => {
    const { root, panel } = await create('count');
    await click(root, 'PDA 扫码');
    const paste = all(root).find((el) => el.props.placeholder === '扫码后回车，可连续扫不同批次')!.props.onPaste;
    const preventDefault = vi.fn();
    paste({ preventDefault, clipboardData: { getData: () => '0001\t0\r\n0002\t0.0000000001' } });
    await settle();
    expect(preventDefault).toHaveBeenCalled();
    const second = { ...item, value: '52', eventMark: '18' };
    api.postRequest.mockResolvedValueOnce({ data: [[item], []] });
    await click(root, '核对并整批带入');
    expect(panel().draft.lines).toHaveLength(0);
    api.postRequest.mockResolvedValueOnce({ data: [[item], [second]] });
    await click(root, '核对并整批带入');
    expect(api.postRequest).toHaveBeenLastCalledWith('/admin/stock/count/scan-previews', { warehouseId: '33', codes: ['0001', '0002'] });
    expect(panel().draft.lines).toMatchObject([
      { lotId: item.value, quantity: '0', eventMark: item.eventMark },
      { lotId: '52', quantity: '0.0000000001', eventMark: '18' },
    ]);
    const area = all(root).find((el) => el.type === 'a-textarea' && el.props.rows === 6)!.props;
    area['onUpdate:value']('0002\n0003');
    await settle();
    api.postRequest.mockResolvedValueOnce({ data: [[second], [{ ...item, value: '53' }]] });
    await click(root, '核对并整批带入');
    expect(panel().draft.lines).toHaveLength(2);
    expect(api.warning).toHaveBeenLastCalledWith(expect.stringContaining('批次已在明细中'));
  });
  it('按框盘点逐框展开，任何批次重复则清单整体不写入，框号撤权后入口消失', async () => {
    api.denied.add('stock:count:scan');
    const { root, panel } = await create('count');
    await click(root, 'PDA 扫码');
    const paste = all(root).find((el) => el.props.placeholder === '扫码后回车，可连续扫不同批次')!.props.onPaste;
    paste({ preventDefault: vi.fn(), clipboardData: { getData: () => 'F01\nF02' } });
    await settle();
    const second = { ...item, value: '51', eventMark: '12' };
    api.postRequest.mockResolvedValueOnce({ data: [[item], [item, second]] });
    await click(root, '核对并整批带入');
    expect(panel().draft.lines).toHaveLength(0);
    api.postRequest.mockResolvedValueOnce({ data: [[item], [second, { ...item, value: '52' }]] });
    await click(root, '核对并整批带入');
    expect(api.postRequest).toHaveBeenLastCalledWith('/admin/stock/count/frame-previews', { warehouseId: '33', codes: ['F01', 'F02'] });
    expect(panel().draft.lines).toMatchObject([{ lotId: item.value }, { lotId: '51' }, { lotId: '52' }]);
    expect(panel().draft.lines[0].quantity).toBeUndefined();
    api.denied.add('stockFrame.frameCode');
    const next = await create('count');
    expect(content(next.root)).not.toContain('PDA 扫码');
  });
  async function stocktake(kind: 'count' | 'toolcount' | 'consumecount') {
    const { root, panel } = await create(kind);
    await pick(root, [item, { ...item, value: '123', take: '0' }, { ...item, value: '124', balance: '0' },
      { ...item, value: '125', take: '3.2' }, { ...item, value: '126', balance: '0.0000000001' }]);
    const table = () => all(root).find((el) => el.type === 'table' &&
      (el.props.tableId ?? el.props['table-id']) === TABLE_ID_CONST.STOCK_LINES[kind])!.props;
    const rows = panel().draft.lines;
    const select = async (...indices: number[]) => {
      const props = table();
      const rowKey = props.rowKey ?? props['row-key'];
      (props.rowSelection ?? props['row-selection']).onChange(indices.map((index) => rowKey(rows[index])));
      await settle();
    };
    const fill = () => all(root).find((el) => el.type === 'a-button' && content(el) === '带入账面数')!.props;
    const values = () => rows.map((r: { quantity?: string }) => r.quantity);
    return { root, table, rows, select, fill, values };
  }
  it.each(['count', 'toolcount', 'consumecount'] as const)('%s 带入账面数只填勾选的空实盘数，保留手填数量、零和未勾选行', async (kind) => {
    const { root, select, fill, values } = await stocktake(kind);
    expect(fill().disabled).toBe(true);
    expect(fill().title).toContain('先勾选');
    fill().onClick();
    expect(values()).toEqual([undefined, '0', undefined, '3.2', undefined]);
    await select(4, 3, 1, 2);
    expect(content(root)).toContain('可带入 2 行');
    await click(root, '带入账面数');
    expect(values()).toEqual([undefined, '0', '0', '3.2', '0.0000000001']);
    expect(fill().disabled).toBe(true);
    await select(0);
    await click(root, '带入账面数');
    expect(values()).toEqual(['6.01', '0', '0', '3.2', '0.0000000001']);
  });
  it('盘点表头筛选后清理旧勾选，即使旧选择迟到也不改筛掉的原行', async () => {
    api.filtered = true;
    const { root, table, rows, select, fill, values } = await stocktake('count');
    table().onLocalRows(rows);
    await select(0, 2);
    expect(fill().disabled).toBe(false);
    table().onQueryChange();
    table().onLocalRows([rows[4], rows[2]]);
    await settle();
    expect(fill().disabled).toBe(true);
    await select(0, 2);
    await click(root, '带入账面数');
    expect(values()).toEqual([undefined, '0', '0', '3.2', undefined]);
    await select(4);
    table().onLocalRows([rows[2]]);
    await settle();
    expect(fill().disabled).toBe(true);
    fill().onClick();
    expect(values()[4]).toBeUndefined();
  });
  it.each(['stockCount.bookQuantity', 'stockCountCreate.quantity', 'stockCountCreate.lines'])('带入账面数前复查 %s 权限', async (field) => {
    const { select, fill, values } = await stocktake('count');
    await select(0);
    const apply = fill().onClick;
    api.denied.add(field);
    apply();
    expect(values()[0]).toBeUndefined();
  });
  it('配货承接和直接出库可以同单，承接只提交配货行、原批次和填写的数量', async () => {
    const { root } = await create('sale');
    field(root, 'customerId').onChange('12', { label: '样例客户' });
    await settle();
    await pick(root, [{ ...sourceItem, take: '1.01' }], '选择配货单');
    for (const key of ['lotId', 'sourceLineId']) expect(field(root, key).readonly).toBe(true);
    await pick(root, [{ value: sourceItem.lotId, label: 'CP01', take: '3', styleId: '11' }]);
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([
      { sourceLineId: sourceItem.value, lotId: sourceItem.lotId, quantity: '1.01' },
      { lotId: sourceItem.lotId, quantity: '3' },
    ]);
  });
  it('撤销承接权限后保留原配货明细只读，仍可直接销售', async () => {
    api.denied.add('stock:sale:transfer');
    const { root, editor } = mount('sale');
    api.getRequest.mockResolvedValueOnce({
      data: { id: '22', version: 0, status: 'DRAFT', customerId: '1', warehouseId: '2', lines: [{ id: '3', sourceLineId: sourceItem.value, quantity: '2' }] },
    });
    await editor.open({ id: '22' });
    await settle();
    expect(field(root, 'quantity').readonly).toBe(true);
    const other = await create('sale');
    await pick(other.root, [{ value: sourceItem.lotId, label: 'CP01', take: '1', styleId: '11' }]);
    expect(field(other.root, 'quantity').readonly).toBe(false);
  });
  it.each(['sale', 'salereturn'] as const)('%s 来源拆行带入后改量仍按同一单行汇总，超过十位小数的末位也拦截', async (kind) => {
    const { root, panel } = await create(kind);
    field(root, 'customerId').onChange('12');
    await settle();
    await pick(root, [{ ...sourceItem, take: '1', sourceLimit: '2.0000000001' }], kind === 'sale' ? '选择配货单' : '选择销售出库单');
    const table = all(root).find((el) => el.type === 'table')!.props;
    (table.rowSelection ?? table['row-selection']).onChange([(table.rowKey ?? table['row-key'])(panel().draft.lines[0])]);
    await settle();
    await click(root, '复制明细');
    panel().draft.lines[1].quantity = '1.0000000002';
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('第 2 行'));
    expect(api.postRequest).not.toHaveBeenCalled();
    panel().draft.lines[1].quantity = '1.0000000001';
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines[1]).toEqual({
      sourceLineId: sourceItem.value, quantity: '1.0000000001', ...(kind === 'sale' ? { lotId: sourceItem.lotId } : {}),
    });
  });
  it('配货换仓经原表单确认后清空批次，取消或确认前撤权保留原仓、客户和明细', async () => {
    const { root, panel } = await create('allocate');
    field(root, 'customerId').onChange('12', { label: '演练客户', value: '12' });
    await settle();
    await pick(root, [{ value: sourceItem.lotId, label: 'CP01', take: '2', styleId: '11' }]);
    const swap = () => field(root, 'warehouseId').onChange('44', { value: '44', label: 'W-02 · 演练仓' });
    const before = { warehouseId: '33', customerId: '12', lines: [{ lotId: sourceItem.lotId, quantity: '2' }] };
    expect(field(root, 'warehouseId')['allocation-mode'] ?? field(root, 'warehouseId').allocationMode).toBe('create');
    swap();
    expect(panel().draft).toMatchObject(before);
    api.confirm.mock.calls[0][0].afterClose();
    expect(panel().draft).toMatchObject(before);
    swap();
    api.denied.add('stockAllocateCreate.warehouseId');
    api.confirm.mock.calls[1][0].onOk();
    api.confirm.mock.calls[1][0].afterClose();
    expect(panel().draft).toMatchObject(before);
    api.denied.clear();
    swap();
    api.confirm.mock.calls[2][0].onOk();
    await settle();
    expect(panel().draft).toMatchObject({ warehouseId: '44', warehouseName: 'W-02 · 演练仓', customerId: '12', lines: [] });
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('更换客户前确认，保留销售直接选批次行并移除原客户配货行', async () => {
    const { root, panel } = await create('sale');
    field(root, 'customerId').onChange('12');
    await settle();
    await pick(root, [{ ...sourceItem, take: '1' }], '选择配货单');
    await pick(root, [{ value: sourceItem.lotId, label: 'CP01', take: '2', styleId: '11' }]);
    field(root, 'customerId').onChange('13');
    expect(panel().draft.customerId).toBe('12');
    expect(panel().draft.lines).toHaveLength(2);
    api.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(panel().draft.customerId).toBe('13');
    expect(panel().draft.lines).toMatchObject([{ quantity: '2' }]);
  });
  it.each([['factoryreject','factoryId'], ['salereturn','customerId']] as const)('%s 更换来源单位时清空原关联行，复制时也须重选', async (kind, key) => {
    const { root, panel } = await create(kind);
    field(root, key).onChange('123');
    await settle();
    await pick(root, [{ ...sourceItem, take: '1' }]);
    field(root, key).onChange('456');
    expect(panel().draft[key]).toBe('123');
    expect(panel().draft.lines).toHaveLength(1);
    const other = mount(kind);
    api.getRequest.mockResolvedValueOnce({ data: { ...panel().draft, id: '55' } });
    await other.editor.open({ id: '55', copy: true });
    await settle();
    expect(other.panel().draft.lines).toEqual([]);
    api.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(panel().draft.lines).toEqual([]);
  });
  it('同一原批次的配货承接与直接出库分别计算，退货只扣同一销售行的本次拆行', () => {
    const direct = { lotId: sourceItem.lotId, quantity: '3' };
    const reserved = { lotId: sourceItem.lotId, sourceLineId: sourceItem.value, quantity: '1.0000000001' };
    const draft = [direct, reserved];
    const lot = { value: sourceItem.lotId, label: 'CP01', available: '8' };
    expect(choices('sale', [lot], draft, [reserved], () => true)[0].available).toBe('5');
    expect(choices('sale', [lot], [direct], [direct], (key) => key !== 'sourceLineId')[0].available).toBe('8');
    expect(choices('sale', [sourceItem], draft, [reserved], () => true, true)[0].available).toBe('1');
    expect(choices('salereturn', [sourceItem], draft, [reserved], () => true)[0]).toMatchObject({ available: '1', sourceLimit: '2.0000000001' });
    expect(choices('salereturn', [sourceItem], draft, [reserved], () => false)[0].sourceLimit).toBeUndefined();
    expect(choices('salereturn', [sourceItem], [reserved, reserved], [], () => true)).toEqual([]);
  });
  it('缺新增明细权不查复制来源', async () => {
    api.denied.add('stockCountCreate.quantity');
    const { editor } = mount('count');
    await editor.open({ id: '22', copy: true });
    expect(editor.visible).toBe(false);
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('复制盘点绝不沿用历史快照', async () => {
    const { editor, panel } = mount('count');
    api.getRequest.mockResolvedValueOnce({ data: { id: '22', status: 'POSTED', warehouseId: '33', lines: [{ lotId: '45', quantity: '2' }] } });
    await editor.open({ id: '22', copy: true });
    await settle();
    expect(panel().draft.lines).toEqual([]);
  });
  it('盘点未取到账面快照时禁止提交', async () => {
    const { root } = await create('count');
    await pick(root, [{ ...item, take: '4', eventMark: undefined }]);
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('快照'));
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('库存上限不能低于下限', async () => {
    const { root } = await create('safety');
    await click(root, '添加明细');
    field(root, 'materialId').onChange('5');
    field(root, 'quantity').onChange('4.0000000001');
    field(root, 'upperQuantity').onChange('4');
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('库存上限'));
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('隐藏无权列，修改沿用版本及原明细主键', async () => {
    api.denied.add('stockSale.price');
    const { editor, root } = mount('sale');
    api.getRequest.mockResolvedValueOnce({
      data: {
        id: '22',
        version: 2,
        status: 'DRAFT',
        date: '2026-12-18',
        customerId: '3',
        warehouseId: '33',
        lines: [{ id: '9', lotId: '45', quantity: '2' }],
      },
    });
    await editor.open({ id: '22' });
    await settle();
    expect(all(root).some((el) => el.type === 'field' && el.props.field === 'price')).toBe(false);
    field(root, 'quantity').onChange('3');
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/stock/sale', { id: '22', version: 2, lines: [{ id: '9', quantity: '3' }] }, undefined);
  });
  it('批次预占回加旧草稿，跨行累减，权限不足不派生余量', () => {
    const row = { lotId: item.value, quantity: '3.1' };
    const current = choices('roll', [item], [row, row], [row], () => true)[0];
    expect(current.available).toBe('0.9');
    expect(exceeds({ ...current, take: '0.9000000001' })).toBe(true);
    expect(choices('count', [item], [row], [], () => true)).toEqual([]);
    expect(choices('otherout', [item], [row], [], () => false)[0].available).toBeUndefined();
  });
  async function receiptGrid(root: ReturnType<typeof node>, indices: number[]) {
    const main = all(root).find((el) => el.type === 'table' &&
      (el.props.tableId ?? el.props['table-id']) === TABLE_ID_CONST.STOCK_LINES.selfin)!.props;
    const source = main.dataSource ?? main['data-source'];
    (main.rowSelection ?? main['row-selection']).onChange(indices.map((index) => (main.rowKey ?? main['row-key'])(source[index])));
    await settle();
    await click(root, '按箱试算');
    const modal = () => all(root).find((el) => el.type === 'modal' && el.props.title === '按箱试算入库件数')!;
    const edit = async (name: string, value: string | null) => {
      const control = all(modal()).find((el) => el.type === 'quantity' && el.props['aria-label'] === name)!;
      control.props['onUpdate:value'](value);
      await settle();
    };
    const apply = () => all(modal()).find((el) => el.type === 'a-button' && el.props.type === 'primary')!;
    return { modal, edit, apply };
  }
  it.each(['stockSelfin.rollCount', 'stockSelfinCreate.rollCount'])('实收匹数独立授权，缺少 %s 不影响按箱试算', async (denied) => {
    api.denied.add(denied);
    const { root, panel } = await create('selfin');
    await pick(root, [{ value: item.value, label: 'JG-021', styleId: '30', styleName: '工作服', unit: '件', take: '2' }]);
    const cells = all(root).filter((el) => el.type === 'field' && el.props.field === 'rollCount');
    const columns = all(root).find((el) => el.type === 'table')!.props.columns;
    const visible = denied === 'stockSelfinCreate.rollCount';
    expect(columns.some((column: { dataIndex: string }) => column.dataIndex === 'rollCount')).toBe(visible);
    expect(cells).toHaveLength(visible ? 1 : 0);
    if (visible) {
      expect(cells[0].props.readonly).toBe(true);
      cells[0].props.onChange('7');
      await settle();
    }
    expect(field(root, 'quantity').readonly).toBe(false);
    const { modal } = await receiptGrid(root, [0]);
    expect(content(modal())).toContain('按每行的箱数 × 每箱件数计算。应用只改入库件数，保留其他明细内容。箱数和配比仅用于本次试算。');
    expect(content(modal())).not.toContain('保留原批号、货位和实收匹数');
    await click(modal(), '取消');
    expect(panel().draft.lines[0].rollCount).toBeUndefined();
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it.each([
    { label: '有修改权可改并仅提交新匹数', denied: '', linked: false, visible: true, readonly: false },
    { label: '交接锁定只读回显且不提交旧匹数', denied: '', linked: true, visible: true, readonly: true },
    { label: '缺修改操作权只读回显且无保存入口', denied: 'stock:selfin:update', linked: false, visible: true, readonly: true },
    { label: '缺查看权整列隐藏且不提交旧匹数', denied: 'stockSelfin.rollCount', linked: false, visible: false, readonly: true },
  ])('已有草稿实收匹数权限矩阵：$label', async ({ denied, linked, visible, readonly }) => {
    if (denied) api.denied.add(denied);
    api.getRequest.mockResolvedValueOnce({
      data: {
        id: '888', version: 4, status: 'DRAFT', date: '2026-12-29', warehouseId: '12',
        ...(linked ? { receiptLinked: true } : {}),
        lines: [{ id: '500', progressId: '200', progressName: 'JG-1', skuId: '3', batch: 'AA', quantity: '2', rollCount: '7' }],
      },
    });
    const { editor, root, panel } = mount('selfin');
    await editor.open({ id: '888' });
    await settle();
    const columns = all(root).find((el) => el.type === 'table')!.props.columns;
    const cells = all(root).filter((el) => el.type === 'field' && el.props.field === 'rollCount');
    expect(columns.some((column: { dataIndex: string }) => column.dataIndex === 'rollCount')).toBe(visible);
    expect(cells).toHaveLength(visible ? 1 : 0);
    if (visible) {
      expect(cells[0].props.readonly).toBe(readonly);
      expect(cells[0].props.row.rollCount).toBe('7');
      cells[0].props.onChange('9');
      await settle();
    }
    expect(panel().draft.lines[0].rollCount).toBe(readonly ? '7' : '9');
    if (denied === 'stock:selfin:update') {
      expect(all(root).some((el) => el.props.onClick && content(el).trim() === '保存草稿')).toBe(false);
      expect(api.putRequest).not.toHaveBeenCalled();
      return;
    }
    if (linked) field(root, 'lineRemark').onChange('核对备注');
    else field(root, 'quantity').onChange('5');
    await settle();
    await click(root, '保存草稿');
    await settle();
    expect(api.putRequest).toHaveBeenCalledTimes(1);
    const sentLine = api.putRequest.mock.calls[0][1].lines[0];
    expect(sentLine.id).toBe('500');
    if (!readonly && visible) expect(sentLine.rollCount).toBe('9');
    else expect('rollCount' in sentLine).toBe(false);
  });
  it('实收匹数保存按正 Long 原文拦截非法值，超 JS 安全整数精确保留，留空与清空不误伤', async () => {
    const { root, panel } = await create('selfin');
    await pick(root, [
      { value: item.value, label: 'JG-021', styleId: '30', styleName: '工作服', unit: '件', take: '2' },
      { value: '889', label: 'JG-022', styleId: '30', styleName: '工作服', unit: '件', take: '2' },
    ]);
    Object.assign(panel().draft.lines[0], { skuId: '911' });
    Object.assign(panel().draft.lines[1], { skuId: '912' });
    const cellAt = (index: number) => all(root).filter((el) => el.type === 'field' && el.props.field === 'rollCount')[index]!.props;
    for (const bad of ['0', '-1', '1.25', '1e2', '9223372036854775808', '9999999999999999999']) {
      cellAt(0).onChange(bad);
      await settle();
      api.warning.mockClear();
      await click(root, '保存草稿');
      await settle();
      expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('实收匹数'));
      expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('正整数'));
      expect(api.postRequest).not.toHaveBeenCalled();
    }
    cellAt(0).onChange('9007199254740993');
    cellAt(1).onChange(undefined);
    await settle();
    await click(root, '保存草稿');
    await settle();
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    const sent = api.postRequest.mock.calls[0][1].lines;
    expect(sent[0].rollCount).toBe('9007199254740993');
    expect('rollCount' in sent[1]).toBe(false);

    api.getRequest.mockResolvedValueOnce({
      data: {
        id: '889', version: 1, status: 'DRAFT', date: '2026-12-29', warehouseId: '12',
        lines: [{ id: '600', progressId: '200', progressName: 'JG-1', skuId: '3', quantity: '3', rollCount: '7' }],
      },
    });
    const existing = mount('selfin');
    await existing.editor.open({ id: '889' });
    await settle();
    const existingCell = all(existing.root).filter((el) => el.type === 'field' && el.props.field === 'rollCount')[0]!.props;
    expect(existingCell.readonly).toBe(false);
    existingCell.onChange(undefined);
    await settle();
    expect(existing.panel().draft.lines[0].rollCount).toBeUndefined();
    api.putRequest.mockResolvedValueOnce({ data: '889' });
    api.getRequest.mockResolvedValueOnce({
      data: {
        id: '889', version: 2, status: 'DRAFT', date: '2026-12-29', warehouseId: '12',
        lines: [{ id: '600', progressId: '200', progressName: 'JG-1', skuId: '3', quantity: '3', rollCount: null }],
      },
    });
    api.warning.mockClear();
    await click(existing.root, '保存草稿');
    await settle();
    expect(api.warning).not.toHaveBeenCalled();
    expect(api.putRequest).toHaveBeenCalledTimes(1);
    expect(api.putRequest.mock.calls[0][1].lines[0]).toMatchObject({ id: '600', rollCount: null });
  });
  it('按箱试算保留同报工的原行和拆行，按稳定键回填，整单保存只传业务字段', async () => {
    const { root, panel } = await create('selfin');
    await pick(root, [
      { value: item.value, label: 'JG-021', styleId: '30', styleName: '工作服', color: '红', size: 'M', unit: '件', take: '4', sourceLimit: '13' },
      { value: '889', label: 'JG-022', styleId: '30', styleName: '工作服', color: '红', size: 'L', take: '2', unit: '件' },
    ]);
    const lines = panel().draft.lines;
    const cells = all(root).filter((el) => el.type === 'field' && el.props.field === 'rollCount');
    expect(cells).toHaveLength(2);
    expect(cells[0].props).toMatchObject({ label: '实收匹数', readonly: false });
    // 将表格实际生成的属性、原行和回调交给真实单元格，避免直接写入草稿掩盖漏列或输入类型错误。
    const { default: Entry } = await vi.importActual<typeof import('../components/entry-field.vue')>('../components/entry-field.vue');
    renderVue(Entry, '../components/entry-field.vue');
    const app = renderer.createApp(Entry, { ...cells[0].props });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const tag of ['a-select', 'a-auto-complete', 'a-date-picker', 'a-input', 'a-checkbox']) app.component(tag, container(tag));
    const cell = node('root');
    app.mount(cell);
    cleanups.push(() => app.unmount());
    const input = all(cell).find((el) => el.type === 'quantity' && el.props['aria-label'] === '实收匹数')!;
    input.props['onUpdate:value']('7');
    await settle();
    expect(lines.map((row: { rollCount?: string }) => row.rollCount)).toEqual(['7', undefined]);
    Object.assign(lines[0], { binId: '11', binName: 'A01', skuId: '911', batch: 'B-001' });
    Object.assign(lines[1], { binId: '13', skuId: '912', batch: 'B-003' });
    const main = all(root).find((e) => e.type === 'table')!.props;
    (main.rowSelection ?? main['row-selection']).onChange([(main.rowKey ?? main['row-key'])(lines[0])]);
    await settle();
    await click(root, '同报工拆行');
    expect(lines[2].rollCount).toBeUndefined();
    Object.assign(lines[2], { binId: '12', binName: 'A02', batch: 'B-002', quantity: '1' });
    const { modal, edit, apply } = await receiptGrid(root, [2, 0]);
    expect(content(modal())).toContain('B-001');
    expect(content(modal())).not.toContain('B-003');
    await edit('第 1 行箱数', '2');
    await edit('统一箱数', '3');
    await click(modal(), '填入空白箱数（1）');
    await edit('第 1 行每箱件数', '2.5');
    await edit('第 3 行每箱件数', '3');
    expect(apply().props.disabled).toBe(true);
    await edit('第 1 行每箱件数', '3');
    expect(content(modal())).toContain('同报工合计超参考量 2 件');
    await edit('第 1 行每箱件数', '2');
    expect(content(modal())).not.toContain('超参考量');
    expect(lines.map((r: { quantity: string }) => r.quantity)).toEqual(['4', '2', '1']);
    expect(api.postRequest).not.toHaveBeenCalled();
    await click(modal(), '确认替换 1 行件数');
    expect(lines.map((r: { quantity: string }) => r.quantity)).toEqual(['4', '2', '9']);
    expect(lines[0]).toMatchObject({ rollCount: '7', batch: 'B-001', binId: '11', skuId: '911' });
    expect(lines[2]).toMatchObject({ batch: 'B-002', binId: '12', skuId: '911' });
    expect(api.postRequest).not.toHaveBeenCalled();
    await click(root, '保存草稿');
    const sent = api.postRequest.mock.calls[0][1].lines;
    expect(sent).toEqual([
      { progressId: item.value, skuId: '911', quantity: '4', binId: '11', batch: 'B-001', rollCount: '7' },
      { progressId: '889', skuId: '912', quantity: '2', binId: '13', batch: 'B-003' },
      { progressId: item.value, skuId: '911', quantity: '9', binId: '12', batch: 'B-002' },
    ]);
  });
  it('草稿改量只提交变化的件数，原货位、批号、实收匹数及未勾选行不重写', async () => {
    const { root, panel, editor } = mount('selfin');
    api.getRequest.mockResolvedValueOnce({ data: {
      id: '888', version: 4, status: 'DRAFT', date: '2026-12-29', warehouseId: '12',
      lines: [
        { id: '500', progressId: '200', progressName: 'JG-1', skuId: '3', batch: 'AA', quantity: '2' },
        { id: '501', progressId: '200', progressName: 'JG-1', skuId: '3', batch: 'AB', binId: '7', rollCount: '2', quantity: '3' },
      ],
    } });
    await editor.open({ id: '888' });
    await settle();
    const { modal, edit } = await receiptGrid(root, [1]);
    await edit('第 2 行箱数', '2');
    await edit('第 2 行每箱件数', '3');
    await click(modal(), '确认替换 1 行件数');
    expect(panel().draft.lines[1]).toMatchObject({ id: '501', batch: 'AB', binId: '7', rollCount: '2', quantity: '6' });
    await click(root, '保存草稿');
    expect(api.putRequest.mock.calls[0][1].lines).toEqual([{ id: '500' }, { id: '501', quantity: '6' }]);
  });
  it('已有入库单按箱试算保留未勾选行，取消、变更批号及撤权后都不写入', async () => {
    const { root, panel, editor } = mount('selfin');
    api.getRequest.mockResolvedValueOnce({ data: {
      id: '888', version: 4, status: 'DRAFT', date: '2026-12-29', warehouseId: '12',
      lines: [
        { id: '500', progressId: '200', progressName: 'JG-1', skuId: '3', batch: 'AA', quantity: '2' },
        { id: '501', progressId: '200', progressName: 'JG-1', skuId: '3', batch: 'AB', quantity: '3' },
      ],
    } });
    await editor.open({ id: '888' });
    await settle();
    const lines = panel().draft.lines;
    for (const action of ['cancel', 'stale', 'revoke']) {
      const { modal, edit } = await receiptGrid(root, [1]);
      expect(content(modal())).not.toContain('参考量');
      await edit('第 2 行箱数', '5');
      await edit('第 2 行每箱件数', '2');
      if (action === 'cancel') await click(modal(), '取消');
      else {
        if (action === 'stale') lines[1].batch = 'AC';
        if (action === 'revoke') api.denied.add('stockSelfin.quantity');
        await click(modal(), '确认替换 1 行件数');
        expect(api.warning).toHaveBeenCalledWith('明细、勾选或权限已变化，请重新选择后试算');
      }
      expect(lines.map((r: { quantity: string }) => r.quantity)).toEqual(['2', '3']);
      expect(api.putRequest).not.toHaveBeenCalled();
    }
  });
  it('入库试算沿用新建和编辑权限，参考量按最近一次授权总额计算，未选行只计一次', async () => {
    const { root, panel } = await create('selfin');
    const first = { value: item.value, label: 'JG-01', styleId: '41', size: 'M', take: '4', available: '10' };
    await pick(root, [first]);
    const selected = choices('selfin', [first], panel().draft.lines, [], () => true)[0];
    expect(selected).toMatchObject({ available: '6', sourceLimit: '10' });
    await pick(root, [{ ...selected, take: '1' }]);
    const grid = await receiptGrid(root, [1]);
    await grid.edit('第 2 行箱数', '2');
    await grid.edit('第 2 行每箱件数', '4');
    expect(content(grid.modal())).toContain('未选行已填 4 件');
    expect(content(grid.modal())).toContain('同报工合计超参考量 2 件');
    await grid.edit('第 2 行每箱件数', '3');
    expect(content(grid.modal())).not.toContain('超参考量');
    await click(grid.modal(), '确认替换 1 行件数');
    expect(panel().draft.lines.map((line: { quantity: string }) => line.quantity)).toEqual(['4', '6']);
    expect(choices('selfin', [first], [], [], (key) => key !== 'available')[0].sourceLimit).toBeUndefined();
    api.denied.add('stockSelfinCreate.quantity');
    const denied = mount('selfin');
    await denied.editor.open();
    await settle();
    expect(content(denied.root)).not.toContain('按箱试算');
  });
  it('本单筛选拒绝迟到勾选，试算中筛掉原行时禁止应用', async () => {
    api.filtered = true;
    const { root, panel } = await create('selfin');
    await pick(root, [
      { value: '281', label: 'JG-01', styleId: '41', take: '4' },
      { value: '282', label: 'JG-02', styleId: '41', take: '2' },
    ]);
    const lines = panel().draft.lines;
    const main = all(root).find((el) => el.type === 'table')!.props;
    const key = main.rowKey ?? main['row-key'];
    main.onLocalRows([lines[1]]);
    (main.rowSelection ?? main['row-selection']).onChange([key(lines[0]), key(lines[1])]);
    await settle();
    const open = all(root).find((el) => el.type === 'a-button' && content(el) === '按箱试算')!;
    expect(open.props.disabled).toBe(true);
    open.props.onClick();
    await settle();
    expect(all(root).some((el) => el.type === 'modal')).toBe(false);
    main.onLocalRows(lines);
    const { modal, edit, apply } = await receiptGrid(root, [1, 0]);
    await edit('第 1 行箱数', '2');
    await edit('第 2 行箱数', '2');
    await edit('第 1 行每箱件数', '3');
    await edit('第 2 行每箱件数', '3');
    const grid = all(modal()).find((el) => el.type === 'table')!.props;
    const rows = grid.dataSource ?? grid['data-source'];
    grid.onLocalRows([rows[0]]);
    await settle();
    expect(apply().props.disabled).toBe(true);
    apply().props.onClick();
    await settle();
    expect(lines.map((r: { quantity: string }) => r.quantity)).toEqual(['4', '2']);
    grid.onLocalRows([rows[1], rows[0]]);
    await settle();
    await click(modal(), '确认替换 2 行件数');
    expect(lines.map((r: { quantity: string }) => r.quantity)).toEqual(['6', '6']);
  });
  it('隐藏报工参考量及批号时不显示原值，已过账或没有转单权限时无试算入口', async () => {
    api.denied.add('stockSelfin.available');
    api.denied.add('stockSelfin.batch');
    api.denied.add('stockSelfin.totalQuantity');
    const { root, panel } = await create('selfin');
    await pick(root, [{ value: '283', label: 'JG-01', styleId: '41', take: '4', sourceLimit: '21' }]);
    panel().draft.lines[0].batch = '不可见批号';
    const { modal, edit } = await receiptGrid(root, [0]);
    await edit('第 1 行箱数', '3');
    await edit('第 1 行每箱件数', '3');
    expect(content(modal())).not.toMatch(/参考量|不可见批号|已选合计/);
    await click(modal(), '取消');
    for (const status of ['POSTED', 'DRAFT']) {
      if (status === 'DRAFT') api.denied.add('stock:selfin:transfer');
      const locked = mount('selfin');
      api.getRequest.mockResolvedValueOnce({ data: {
        id: '889', version: 5, status, warehouseId: '12', lines: [{ id: '211', progressId: '283', quantity: '5' }],
      } });
      await locked.editor.open({ id: '889' });
      await settle();
      expect(content(locked.root)).not.toContain('按箱试算');
    }
  });
  it('报工候选已排除原草稿，只扣当前拆行，不混用库存批次主键', () => {
    const row = { progressId: item.value, quantity: '3.01' };
    const current = choices('selfin', [item], [row, { lotId: item.value, quantity: '10' }], [row], () => true)[0];
    expect(current.available).toBe('0.99');
    expect(choices('selfin', [item], [row, row], [], () => true)).toEqual([]);
  });
  it('同一报工可分货位拆行，不复制数量、货位和批号，也不提交已授权只读维度', async () => {
    const { root, panel } = await create('selfin');
    await pick(root, [{ value: item.value, label: 'JG-021', styleId: '30', styleName: '工作服', color: '红', unit: '件', take: '4' }]);
    field(root, 'binId').onChange('11', { label: 'A01' });
    field(root, 'skuId').onChange('911', { label: '品牌甲 / 红' });
    field(root, 'batch').onChange('B-001');
    await settle();
    const table = all(root).find((el) => el.type === 'table')!.props;
    (table.rowSelection ?? table['row-selection']).onChange([(table.rowKey ?? table['row-key'])(panel().draft.lines[0])]);
    await settle();
    await click(root, '同报工拆行');
    await settle();
    const second = panel().draft.lines[1];
    expect(second).toMatchObject({ progressId: item.value, styleName: '工作服' });
    for (const k of ['quantity', 'binId', 'binName', 'batch']) expect(second[k]).toBeUndefined();
    second.binId = '12';
    second.quantity = '1';
    second.batch = 'B-002';
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([
      { progressId: item.value, skuId: '911', quantity: '4', binId: '11', batch: 'B-001' },
      { progressId: item.value, skuId: '911', quantity: '1', binId: '12', batch: 'B-002' },
    ]);
  });
  it('子款制单报工锁定规格，按库位拆行后继续锁定，保存不提交锁定标记', async () => {
    const { root, panel } = await create('selfin');
    await pick(root, [
      { value: item.value, label: 'JG-022', mpsLineId: '190', styleId: '31', styleName: '上衣', skuId: '912', skuName: '红 · S', take: '2' },
    ]);
    expect(field(root, 'skuId').readonly).toBe(true);
    field(root, 'skuId').onChange('911', { label: '红 · S' });
    const table = all(root).find((el) => el.type === 'table')!.props;
    (table.rowSelection ?? table['row-selection']).onChange([(table.rowKey ?? table['row-key'])(panel().draft.lines[0])]);
    await settle();
    await click(root, '同报工拆行');
    await settle();
    expect(panel().draft.lines[1]).toMatchObject({ skuPinned: true, skuId: '912' });
    panel().draft.lines[1].quantity = '1';
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([
      { progressId: item.value, skuId: '912', quantity: '2' },
      { progressId: item.value, skuId: '912', quantity: '1' },
    ]);
  });
  it('复制成品入库单时重选报工，撤销转单权后禁止再建单', async () => {
    const { editor, panel } = mount('selfin');
    api.getRequest.mockResolvedValueOnce({ data: { id: '22', status: 'POSTED', warehouseId: '33', lines: [{ progressId: '45', quantity: '2' }] } });
    await editor.open({ id: '22', copy: true });
    await settle();
    expect(panel().draft.lines).toEqual([]);
    expect(api.recommend).not.toHaveBeenCalled();
    api.denied.add('stock:selfin:transfer');
    const second = mount('selfin');
    await second.editor.open();
    expect(second.editor.visible).toBe(false);
  });
  it('数量符号、精度、金额和差异不走浮点', () => {
    expect(numberIssue('adjust', 'quantity', '0')).toBeTruthy();
    expect(numberIssue('adjust', 'quantity', '-1')).toBeUndefined();
    expect(numberIssue('sale', 'quantity', '-1')).toBeTruthy();
    expect(numberIssue('sale', 'quantity', '0.00000000001')).toBeTruthy();
    expect(difference({ quantity: '0.0000000001', bookQuantity: '0.0000000002' })).toBe('-0.0000000001');
    expect(
      total(
        [
          { quantity: '0.0000000011', price: '0.5' },
          { quantity: '1234567890123456789', price: '2' },
        ],
        amount
      )
    ).toBe('2469135780246913578.0000000006');
  });
});
describe('批次选择与权限', () => {
  async function picker(kind: Kind, documentId?: string, partyId?: string, sales?: { skuId: string; salesPo: string; quota: string }) {
    const { default: Picker } = await vi.importActual<typeof import('../components/lot-picker.vue')>('../components/lot-picker.vue');
    renderVue(Picker, '../components/lot-picker.vue');
    const onAppend = vi.fn();
    const app = renderer.createApp(Picker, { kind, warehouse: '35', documentId, partyId, ...sales, sourceLine: kind === 'sale', previous: [], lines: [], onAppend });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const tag of ['a-modal', 'a-space', 'a-input-search', 'a-button', 'a-alert', 'a-radio-group', 'a-radio-button', 'a-pagination']) app.component(tag, container(tag));
    const root = node('root');
    app.mount(root);
    cleanups.push(() => app.unmount());
    const search = all(root).find((el) => el.type === 'a-input-search')!.props.onSearch;
    return { root, onAppend, search };
  }
  it.each(['sale', 'salereturn'] as const)('%s 候选按客户和仓库读取，排除本单占量，超量不允许带入', async (kind) => {
    api.getRequest.mockResolvedValueOnce({ data: [sourceItem] });
    const { root, onAppend } = await picker(kind, item.value, '222');
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/options/sourceLineId',
      expect.objectContaining({ warehouseId: '35', parent: '222', documentId: item.value }));
    const input = all(root).find((el) => el.type === 'quantity')!.props;
    input['onUpdate:value']('2.0000000002');
    await settle();
    expect(all(root).find((el) => el.type === 'quantity')!.props.status).toBe('error');
    input['onUpdate:value']('2.0000000001');
    await settle();
    await click(root, '带入所选（1）');
    expect(onAppend.mock.calls[0][0][0]).toMatchObject({ value: sourceItem.value, take: '2.0000000001' });
  });
  it('订单配货只显示匹配的规格与 PO，带入数量不超过销售余量', async () => {
    const matched = { ...sourceItem, po: '官方', skuId: '987', skuName: '乙 · 蓝 / L' };
    api.getRequest.mockResolvedValueOnce({ data: [matched, { ...matched, po: '海外', value: '2' }, { ...matched, skuId: '789', value: '3' }] });
    const { root, onAppend } = await picker('allocate', undefined, undefined, { skuId: '987', salesPo: '官方', quota: '1.2' });
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/allocate/options/lotId', expect.objectContaining({ parent: '987', warehouseId: '35' }));
    expect(all(root).filter((el) => el.type === 'quantity')).toHaveLength(1);
    const table = all(root).find((el) => el.type === 'table')!.props;
    (table.rowSelection ?? table['row-selection']).onChange([matched.value]);
    await settle();
    await click(root, '按剩余可配量带入');
    await settle();
    await click(root, '带入所选（1）');
    expect(onAppend.mock.calls[0][0][0]).toMatchObject({ value: matched.value, skuId: '987', take: '1.2' });
  });
  it('退厂仅查询指定仓库及加工厂的可追溯批次', async () => {
    await picker('factoryreject');
    expect(api.getRequest).not.toHaveBeenCalled();
    api.getRequest.mockResolvedValueOnce({ data: [] });
    await picker('factoryreject', undefined, item.value);
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/factoryreject/options/lotId', expect.objectContaining({ warehouseId: '35', parent: item.value }));
  });
  it('条码保留前导零，跨批次不擅自勾选，唯一匹配可连续扫码', async () => {
    api.getRequest.mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [sourceItem, { ...sourceItem, value: '123' }] })
      .mockResolvedValueOnce({ data: [sourceItem] });
    const { root, search, onAppend } = await picker('allocate');
    await settle();
    all(root).find((el) => el.type === 'a-radio-group')!.props['onUpdate:value']('sku');
    await settle();
    search('00120');
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/allocate/options/lotId', expect.objectContaining({ barcode: '00120', keyword: undefined }));
    expect(content(root)).toContain('带入所选（0）');
    search('00121');
    await settle();
    await click(root, '带入所选（1）');
    expect(onAppend.mock.calls[0][0][0].value).toBe(sourceItem.value);
  });
  it('生产报工可按单号精确选择并带入授权余量', async () => {
    api.getRequest
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [{ value: item.value, label: 'JG-01', available: '2', styleId: '10', styleName: '风衣' }] });
    const { root, onAppend, search } = await picker('selfin', '999999999999999999');
    search('JG-01');
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(
      '/admin/stock/selfin/options/progressId',
      expect.objectContaining({ keyword: 'JG-01', warehouseId: '35', parent: '999999999999999999' })
    );
    await click(root, '按可入库量带入');
    await click(root, '带入所选（1）');
    expect(onAppend.mock.calls[0][0][0]).toMatchObject({ value: item.value, take: '2' });
  });
  it('连续扫码排队处理，跨搜索保留选择，重复扫描不多带入', async () => {
    let unblock!: () => void;
    api.getRequest.mockReturnValueOnce(
      new Promise((resolve) => {
        unblock = () => resolve({ data: [] });
      })
    );
    const other = { ...item, lotName: 'P-02', value: '882' };
    api.getRequest
      .mockResolvedValueOnce({ data: [item] })
      .mockResolvedValueOnce({ data: [other] })
      .mockResolvedValueOnce({ data: [item] });
    const { root, onAppend, search } = await picker('count');
    search('P-01');
    search('P-02');
    search('P-01');
    unblock();
    await settle();
    expect(api.getRequest.mock.calls.map((c) => c[1].keyword)).toEqual(['', 'P-01', 'P-02', 'P-01']);
    await click(root, '核对全部已选（2）');
    await click(root, '按账面带入实盘数');
    await click(root, '带入所选（2）');
    expect(onAppend.mock.calls[0][0].map((r: { value: string; take: string }) => [r.value, r.take])).toEqual([
      [item.value, '6.01'],
      [other.value, '6.01'],
    ]);
  });
  it('卷号精确匹配区分大小写，不能因同名卷可用量为零就自动选另一卷', async () => {
    const other = { ...item, lotName: 'p-01', value: '521' };
    api.getRequest
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [{ ...item, available: '0' }, other] })
      .mockResolvedValueOnce({ data: [item, other] });
    const { root, onAppend, search } = await picker('roll');
    search('P-01');
    await settle();
    const table = () => all(root).find((el) => el.type === 'table')!.props;
    expect((table().rowSelection ?? table()['row-selection']).selectedRowKeys).toEqual([]);
    search('p-01');
    await settle();
    await click(root, '带入所选（1）');
    expect(onAppend.mock.calls[0][0][0].value).toBe('521');
  });
  it('物料台账无实存权限时不允许以选量功能间接带入账面数', async () => {
    api.denied.add('supplyInbound.balance');
    api.getRequest.mockResolvedValueOnce({ data: [item] });
    const { root } = await picker('count');
    await settle();
    const button = all(root).find((el) => el.type === 'a-button' && el.children.some((c) => c.text.includes('按账面')));
    expect(!button || button.props.disabled).toBe(true);
  });
  it('切换商品先清除原款 PO，重填同名颜色时仍提交复核', async () => {
    const { editor, root, panel } = mount('otherin');
    api.getRequest.mockResolvedValueOnce({
      data: {
        id: '22',
        version: 2,
        status: 'DRAFT',
        date: '2026-12-18',
        warehouseId: '33',
        lines: [{ id: '9', styleId: '45', po: '直营', color: '蓝', size: 'M', quantity: '2' }],
      },
    });
    await editor.open({ id: '22' });
    await settle();
    field(root, 'styleId').onChange('47', { label: '新款' });
    await settle();
    expect(panel().draft.lines[0].po).toBeUndefined();
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('品牌与子款规格'));
    expect(api.putRequest).not.toHaveBeenCalled();
    field(root, 'skuId').onChange('912', { label: '品牌甲 / 蓝', color: '蓝' });
    expect(panel().draft.lines[0].color).toBe('蓝');
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest.mock.calls[0][1].lines[0]).toEqual({ id: '9', styleId: '47', skuId: '912', po: null, color: '蓝', size: null });
  });
  it('物料与款号分行处理，辅料未获颜色授权时不可借面料权限录入', async () => {
    api.denied.add('materialAccessory.colors');
    const { root } = await create('otherin');
    await click(root, '添加明细');
    field(root, 'materialId').onChange('5', { label: '扣子', materialType: 'accessory' });
    await settle();
    for (const k of ['po', 'size', 'color']) expect(all(root).some((el) => el.type === 'field' && el.props.field === k)).toBe(false);
    expect(field(root, 'quantity').readonly).toBe(false);
  });
  it('同一批逐卷登记禁止复用卷号', async () => {
    const { root, panel } = await create('roll');
    await pick(root, [
      { ...item, take: '1' },
      { ...item, take: '2' },
    ]);
    panel().draft.lines[0].barcode = 'R-001';
    panel().draft.lines[1].barcode = 'R-001';
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('卷号重复'));
    expect(api.postRequest).not.toHaveBeenCalled();
  });
});
describe('逐卷快速录入', () => {
  it('同批粘贴先整体核对卷号与数量，不覆盖原卷数量', async () => {
    const { root, panel } = await create('roll');
    await pick(root, [{ ...item, take: '1' }]);
    field(root, 'barcode').onRolls('B01\t1\nB02\t-1');
    expect(panel().draft.lines[0].barcode).toBeUndefined();
    field(root, 'barcode').onRolls('B01\t2\nB02\t3');
    expect(panel().draft.lines[0].barcode).toBeUndefined();
    field(root, 'barcode').onRolls('B01\t1\nB02\t2.0000000001');
    await settle();
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([
      { lotId: item.value, barcode: 'B01', quantity: '1' },
      { lotId: item.value, barcode: 'B02', quantity: '2.0000000001' },
    ]);
  });
  it('扫码连续加卷只复制来源，不默认复制数量与卷号', async () => {
    const { root, panel } = await create('roll');
    await pick(root, [{ ...item, take: '1' }]);
    const props = all(root).find((el) => el.type === 'table')!.props;
    (props.rowSelection ?? props['row-selection']).onChange([(props.rowKey ?? props['row-key'])(panel().draft.lines[0])]);
    await settle();
    for (const barcode of ['BX1', 'bx1', 'BX1']) {
      const input = all(root).find((el) => el.type === 'a-input')!.props;
      input['onUpdate:value'](barcode);
      input.onPressEnter();
      await settle();
    }
    expect(panel().draft.lines).toHaveLength(2);
    expect(panel().draft.lines[1].barcode).toBe('bx1');
    expect(panel().draft.lines[1].quantity).toBeUndefined();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('卷号重复'));
  });
});
describe('仓库候选', () => {
  it('普通新单并行读取设置与默认仓，设置返回前不打开面板，推荐只取一次', async () => {
    let release!: () => void;
    api.settings.mockReturnValueOnce(new Promise<void>((resolve) => { release = resolve; }));
    api.recommend.mockResolvedValueOnce({ id: '77', label: '成品仓' });
    const { editor, panel } = mount('selfin');
    const pending = editor.open();
    await settle();
    expect(api.settings).toHaveBeenCalledOnce();
    expect(api.recommend).toHaveBeenCalledOnce();
    expect(editor.visible).toBe(false);
    release();
    await pending;
    await settle();
    expect(api.recommend).toHaveBeenCalledOnce();
    expect(panel().draft.warehouseId).toBe('77');
    expect(panel().dirty).toBe(false);
  });
  it('新单加载设置时失去仓库权限，忽略已返回的推荐', async () => {
    api.settings.mockImplementationOnce(async () => { api.denied.add('stockSelfinCreate.warehouseId'); });
    api.recommend.mockResolvedValueOnce({ id: '77', label: '成品仓' });
    const { editor, panel } = mount('selfin');
    await editor.open();
    await settle();
    expect(api.recommend).toHaveBeenCalledOnce();
    expect(panel().draft.warehouseId).toBeUndefined();
  });
  it('查看既有单据时不查询默认仓，也不覆盖原单的仓库', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { id: '22', version: 0, status: 'POSTED', warehouseId: '33', lines: [] } });
    const { editor, panel } = mount('selfin');
    await editor.open({ id: '22' });
    await settle();
    expect(api.recommend).not.toHaveBeenCalled();
    expect(api.settings).toHaveBeenCalledWith('22', 0);
    expect(panel().draft.warehouseId).toBe('33');
  });
  it('新单按规则带入仓库，手动改选优先，推荐不产生未保存提示', async () => {
    api.recommend.mockResolvedValueOnce({ id: '9007199254740993555', label: '成品仓' });
    const { editor, root, panel } = mount('selfin');
    await editor.open();
    await settle();
    expect(api.recommend).toHaveBeenCalledWith('stock', 'selfin', { field: 'warehouseId', goods: 'finished' });
    expect(panel().draft).toMatchObject({ warehouseId: '9007199254740993555', warehouseName: '成品仓' });
    expect(panel().dirty).toBe(false);
    field(root, 'warehouseId').onChange('22', { label: '二仓' });
    await settle();
    expect(panel().draft.warehouseName).toBe('二仓');
    expect(panel().dirty).toBe(true);
  });
  it('默认仓查询失败时仍可手动选仓，不采用未授权的第一项', async () => {
    api.recommend.mockRejectedValueOnce(new Error('不可用'));
    const { editor, root, panel } = mount('selfin');
    await editor.open();
    await settle();
    expect(panel().draft.warehouseId).toBeUndefined();
    field(root, 'warehouseId').onChange('22', { label: '手选仓' });
    await settle();
    expect(panel().draft.warehouseId).toBe('22');
  });
  it('按物料推荐返回较晚时，已选择的仓库不得被自动更换', async () => {
    let release!: () => void;
    api.recommend.mockResolvedValueOnce(undefined).mockReturnValueOnce(
      new Promise((resolve) => {
        release = () => resolve({ id: '77', label: '物料仓' });
      })
    );
    const { editor, root, panel } = mount('otherin');
    await editor.open();
    await settle();
    await click(root, '添加明细');
    field(root, 'materialId').onChange('5', { label: '扣子', materialType: 'accessory' });
    await settle();
    expect(api.recommend).toHaveBeenLastCalledWith('stock', 'otherin', { field: 'warehouseId', materialId: '5' });
    field(root, 'warehouseId').onChange('88', { label: '手选仓库' });
    release();
    await settle();
    expect(panel().draft.warehouseId).toBe('88');
  });
  it('调拨两个方向不能自动推荐同仓，匹配失败时仍可手选', async () => {
    api.recommend.mockResolvedValue({ id: '78', label: 'A仓' });
    const { editor, root, panel } = mount('transfer');
    await editor.open();
    await settle();
    expect(panel().draft.warehouseId).toBe('78');
    expect(panel().draft.targetWarehouseId).toBeUndefined();
    field(root, 'targetWarehouseId').onChange('79', { label: 'B仓' });
    await settle();
    expect(panel().draft.targetWarehouseId).toBe('79');
  });
  it.each([
    ['warehouseId', true, 'warehouseFilter'],
    ['warehouseId', false, 'warehouseId'],
    ['targetWarehouseId', true, 'targetWarehouseId'],
  ] as const)('%s 筛选模式 %s 使用 %s', async (field, warehouseFilter, endpoint) => {
    const { default: Entry } = await vi.importActual<typeof import('../components/entry-field.vue')>('../components/entry-field.vue');
    renderVue(Entry, '../components/entry-field.vue');
    const app = renderer.createApp(Entry, { kind: 'transfer', field, warehouseFilter, label: '仓库', row: {} });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const tag of ['a-select', 'a-auto-complete', 'a-date-picker', 'a-input', 'a-checkbox', 'a-button']) app.component(tag, container(tag));
    const root = node('root');
    app.mount(root);
    cleanups.push(() => app.unmount());
    api.getRequest.mockResolvedValueOnce({ data: [] });
    all(root)
      .find((el) => el.type === 'a-select')!
      .props.onDropdownVisibleChange(true);
    await settle();
    expect(api.getRequest.mock.calls[0][0]).toEqual('/admin/stock/transfer/options/' + endpoint);
  });
});
it('跨页检查并提交全部明细，异常行自动切页', async () => {
  const { root } = await create('otherout');
  await pick(
    root,
    Array.from({ length: 22 }, (_, n) => ({ ...item, value: String(n + 1), take: n === 16 ? '' : '1' }))
  );
  const pager = () => all(root).find((el) => el.type === 'a-pagination')!.props;
  const table = all(root).find((el) => el.type === 'table')!.props;
  expect(table.dataSource ?? table['data-source']).toHaveLength(22);
  await click(root, '保存草稿');
  expect(pager().current).toBe(2);
  expect(api.postRequest).not.toHaveBeenCalled();
  const quantities = all(root).filter((el) => el.type === 'field' && el.props.field === 'quantity');
  expect(quantities).toHaveLength(10);
  quantities[6].props.onChange('1.2');
  await settle();
  await click(root, '保存草稿');
  const lines = api.postRequest.mock.calls[0][1].lines;
  expect(lines).toHaveLength(22);
  expect(lines[16]).toEqual({ lotId: '17', quantity: '1.2' });
});
