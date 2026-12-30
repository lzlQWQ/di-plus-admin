import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { TableOperator } from '/@/test-utils/reference-layout';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import List from '../list.vue';
import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
import type { SalesOrder } from '/@/api/business/sales/order/order-model';

const mocks = vi.hoisted(() => ({ page: vi.fn(), post: vi.fn(), download: vi.fn(), open: vi.fn(), denied: new Set<string>() }));
const customer = vi.hoisted(() => ({ dynamicResources: new Set<string>(), references: vi.fn() }));
vi.mock('/@/lib/axios', () => ({
  getDownload: mocks.download,
  getRequest: (path: string, ...args: unknown[]) => path.endsWith('/references') ? customer.references(path, ...args) : mocks.page(path, ...args),
  postRequest: mocks.post,
  putRequest: vi.fn(),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: customer.dynamicResources,
    hasPermission: (perm: string) => !mocks.denied.has(perm),
    canEditField: (name: string, field: string) => !mocks.denied.has(name + '.write.' + field),
    canViewField: (name: string, field: string) => !mocks.denied.has(name + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
  theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  DownOutlined: () => null,
  UpOutlined: () => null,
  SearchOutlined: () => null,
  ReloadOutlined: () => null,
  PlusOutlined: () => null,
}));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ searchable: ref([]), activeCount: ref(0), filters: ref({}), schema: ref() }),
}));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: container('defaults') }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({
        referencesReady: true,
        get arranged() { return ctx.attrs.columns; },
        detail: (_: string, open: () => void) => open(),
      });
      return () => h('design', ctx.attrs);
    },
  }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('reference') }));
vi.mock('/@/components/support/excel-import/ExcelImport.vue', () => ({ default: container('excel') }));
vi.mock('../form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ showModal: (id?: string, copy?: boolean) => mocks.open(ctx.attrs.kind, id, copy) });
      return () => h('editor', ctx.attrs);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));

vi.mock('/@/views/business/sales/packaging/components/packaging-hint.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/sales/order/components/piece-codes.vue', () => ({ default: container('piece-codes') }));
vi.mock('/@/components/business/stock/document-permissions', () => ({ canAllocateSales: () => true }));
vi.mock('/@/components/business/product/usage-link', () => ({ useUsageLink: vi.fn() }));
const component = List as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../list.vue', import.meta.url));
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
const approved = {
  id: '9007199254740993123',
  number: 'X-002',
  version: 0,
  status: 'APPROVED',
  customerId: '12',
};
const data = (number: string) => ({ data: { list: [{ ...approved, number }], total: 100 } });
let cleanup: (() => void) | undefined;
async function mount() {
  const app = renderer.createApp(List);
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'form',
    'form-item',
    'textarea',
    'select',
    'select-option',
    'alert',
    'radio-group',
    'radio-button',
    'card',
    'row',
    'space',
    'range-picker',
    'input',
    'button',
    'list',
    'list-item',
    'modal',
    'pagination',
    'tag',
  ])
    app.component('a-' + name, container(name));
  app.directive('privilege', {});
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  return { root, find: (name: string) => all(root).find((el) => el.type === name)!.props };
}
beforeEach(() => {
  mocks.denied.clear();
  customer.dynamicResources.clear();
  customer.references.mockReset();
  mocks.page.mockReset().mockResolvedValue(data(approved.number));
  mocks.open.mockClear();
  mocks.post.mockReset().mockResolvedValue({});
});
afterEach(() => cleanup?.());

describe('销售列表', () => {
  it.each([true, false])('客户分类按档案主键展示且不进入本单列设计，客户查看权限 %s', async (allowed) => {
    customer.dynamicResources.add('customer');
    if (!allowed) mocks.denied.add('customer.name');
    customer.references.mockResolvedValue({ data: {
      columns: [{ code: 'ext_7', label: '渠道' }], rows: [{ id: '12', values: { ext_7: '经销' } }],
    } });
    const { find } = await mount();
    await settle();
    const references = (name: string) => (find(name).columns as ReferenceColumn<SalesOrder>[]).filter((field) => field.reference);
    expect(references('design')).toHaveLength(0);
    if (!allowed) {
      expect(customer.references).not.toHaveBeenCalled();
      expect(references('table')).toHaveLength(0);
      return;
    }
    expect(customer.references).toHaveBeenCalledWith('/admin/pageFields/customer/references', { view: 'list', ids: '12' });
    const [field] = references('table');
    expect(field.title).toBe('客户·渠道');
    expect(field.companyDisplay(approved)).toBe('经销');
    expect(field.companyDisplay({ ...approved, id: '12', customerId: undefined, customerName: '历史客户' })).toBe('—');
  });
  it('表头条件与主查询共同生效，分页、导出保留已执行的筛选排序，重置清空', async () => {
    const { root, find } = await mount();
    const columns = find('table').columns;
    expect(columns).toHaveLength(12);
    expect(columns).toContainEqual(expect.objectContaining({ dataIndex: 'financeApproved', title: '财审状态' }));
    expect(columns.every((column: { headerQuery: boolean }) => column.headerQuery === true)).toBe(true);
    find('pagination').onChange(2, 20);
    await settle();
    const table = find('table');
    const headerFilters = [{ field: 'customerName', value: '零售' }];
    const headerSort = { field: 'totalAmount', asc: false };
    Object.assign(table.query, { shop: '直营', headerFilters: [{ ...headerFilters[0] }], headerSort: { ...headerSort } });
    table.onQueryChange();
    await settle();
    const applied = { shop: '直营', headerFilters, headerSort };
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/sales/order/page', expect.objectContaining({ ...applied, pageNum: 1 }));
    table.query.headerSort.asc = true;
    table.query.headerFilters[0].value = '未执行';
    find('pagination').onChange(2, 20);
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/sales/order/page', expect.objectContaining({ ...applied, pageNum: 2 }));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/sales/order/exports', expect.objectContaining({ ...applied, pageNum: 1 }));
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith(
      '/admin/sales/order/page',
      expect.objectContaining({ headerFilters: undefined, headerSort: undefined, pageNum: 1 })
    );
  });
  it('失去规格或客户名称权限时不允许相应表头查排', async () => {
    mocks.denied.add('productItem.sizes');
    mocks.denied.add('customer.name');
    const { find } = await mount();
    const keys = find('table').columns.map((column: { dataIndex: string }) => column.dataIndex);
    expect(keys).not.toContain('customerName');
    expect(keys).not.toContain('totalQuantity');
    expect(keys).not.toContain('totalAmount');
  });
  it('客户和店铺可组合，隐藏客户权时不会保留客户条件', async () => {
    const { find } = await mount();
    find('reference')['onUpdate:value']('9007199254740993123');
    find('table').query.shop = '直营';
    find('form').onFinish();
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith(
      '/admin/sales/order/page',
      expect.objectContaining({ customerId: '9007199254740993123', shop: '直营' })
    );
    mocks.denied.add('customer.name');
    find('form').onFinish();
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/sales/order/page', expect.objectContaining({ customerId: undefined, shop: '直营' }));
  });
  it('导出使用已执行的筛选，重置保留每页条数', async () => {
    const { root, find } = await mount();
    const base = { status: 'APPROVED', shop: '门店 A', keyword: 'X-', startDate: '2026-12-25', endDate: '2026-12-28' };
    const extensionFilter = '{"priority":["0"]}';
    find('filters').onChange(extensionFilter);
    find('defaults').onApply(base);
    await settle();

    find('form').onFinish();
    await settle();
    find('input')['onUpdate:value']('未提交');
    find('pagination').onChange(1, 20);
    await settle();
    find('pagination').onChange(2, 20);
    await settle();
    const where = { ...base, extensionFilter, pageSize: 20 };
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/sales/order/page', expect.objectContaining({ ...where, pageNum: 2 }));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/sales/order/exports', expect.objectContaining({ ...where, pageNum: 1 }));
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith(
      '/admin/sales/order/page',
      expect.objectContaining({
        keyword: undefined,
        status: undefined,
        startDate: undefined,
        endDate: undefined,
        extensionFilter: undefined,
        shop: undefined,
        pageNum: 1,
        pageSize: 20,
      })
    );
  });
  it('金额和状态受控时屏蔽列、相关动作及日志', async () => {
    mocks.denied.add('salesOrder.price');
    mocks.denied.add('salesOrder.status');
    const { root, find } = await mount();
    expect(content(root)).not.toMatch(/关闭余量|审核|转配货|变更记录|导入/);
    const keys = find('operator')['model-value'].map((column: { dataIndex: string }) => column.dataIndex);
    expect(keys).not.toContain('totalAmount');
    expect(keys).not.toContain('baseAmount');
    expect(keys).not.toContain('balance');
    expect(keys).not.toContain('status');
  });
  it('清空日期去掉两个端点，旧响应不能覆盖后来查询的结果', async () => {
    const { find } = await mount();
    let release!: (value: unknown) => void;
    mocks.page.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    find('range-picker').onChange(null, ['2026-12-01', '2026-12-28']);
    find('range-picker').onChange(null, null);
    await settle();
    release(data('过期'));
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/sales/order/page', expect.objectContaining({ startDate: undefined, endDate: undefined }));
    expect(find('table')['data-source'][0].number).toBe(approved.number);
  });
});
