import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import List from '../list.vue';
import { routerKey, type Router } from 'vue-router';

const mocks = vi.hoisted(() => ({ page: vi.fn(), post: vi.fn(), download: vi.fn(), open: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/lib/axios', () => ({ getDownload: mocks.download, getRequest: mocks.page, postRequest: mocks.post, putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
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
      ctx.expose({ detail: (_: string, open: () => void) => open() });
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
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));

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
  warehouseId: '12',
  sourceId: '8755',
  sourceType: 'plan',
};
const data = (number: string) => ({ data: { list: [{ ...approved, number }], total: 100 } });
let cleanup: (() => void) | undefined;
async function mount(kind: 'accessory' | 'fabric' = 'fabric', router?: Router) {
  const app = renderer.createApp(List, { kind });
  if (router) app.provide(routerKey, router);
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
  mocks.page.mockReset().mockResolvedValue(data(approved.number));
  mocks.open.mockClear();
  mocks.post.mockReset().mockResolvedValue({});
});
afterEach(() => cleanup?.());

describe('领料通知列表', () => {
  it('制单跳转仅在当前物料入口消费一次，刷新不重复新建', async () => {
    const currentRoute = ref({ path: '/business/notice/accessory/list', query: { mps: '123', production: '112', keep: '1' } });
    const replace = vi.fn(async (route) => {
      currentRoute.value = route;
    });
    const { find } = await mount('fabric', { currentRoute, replace } as unknown as Router);
    expect(mocks.open).not.toHaveBeenCalled();
    currentRoute.value.path = '/business/notice/fabric/list';
    await settle();
    expect(replace).toHaveBeenCalledWith(expect.objectContaining({ query: { keep: '1' } }));
    expect(mocks.open).toHaveBeenCalledTimes(1);
    find('form').onFinish();
    await settle();
    expect(mocks.open).toHaveBeenCalledTimes(1);
  });
  it('辅料入口独立，发料仓被撤权后不再提交原筛选', async () => {
    const { find } = await mount('accessory');
    find('reference')['onUpdate:value']('9007199254740993123');
    find('form').onFinish();
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/notice/accessory/page', expect.objectContaining({ warehouseId: '9007199254740993123' }));
    mocks.denied.add('basicWarehouse.name');
    find('form').onFinish();
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/notice/accessory/page', expect.objectContaining({ warehouseId: undefined }));
  });
  it('无生产来源查询权时丢弃失效默认来源', async () => {
    mocks.denied.add('order:productionorder:query');
    const { find } = await mount();
    find('defaults').onApply({ sourceType: 'plan' });
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/notice/fabric/page', expect.objectContaining({ sourceType: undefined }));
  });
  it.each(['fabric', 'accessory'] as const)('%s 表头按展示列查排，翻页导出复用条件，重置清空', async (kind) => {
    const { root, find } = await mount(kind);
    const table = find('table');
    expect(table.columns).toContainEqual(expect.objectContaining({ dataIndex: 'sourceIdLabel', headerQuery: true }));
    expect(table.columns).toContainEqual(expect.objectContaining({ dataIndex: 'totalQuantity', headerQuery: true }));
    const filters = [{ field: 'sourceIdLabel', value: 'MO-11' }, { field: 'status', value: '已审核' }];
    const sort = { field: 'totalQuantity', asc: false };
    table.query.headerFilters = filters.map(item => ({ ...item }));
    table.query.headerSort = { ...sort };
    table.onQueryChange();
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/notice/' + kind + '/page',
      expect.objectContaining({ headerFilters: filters, headerSort: sort, pageNum: 1 }));
    table.query.headerFilters[0].value = '尚未查询';
    table.query.headerSort.asc = true;
    find('pagination').onChange(2, 20);
    await settle();
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/notice/' + kind + '/exports',
      expect.objectContaining({ headerFilters: filters, headerSort: sort, pageNum: 1 }));
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/notice/' + kind + '/page',
      expect.objectContaining({ headerFilters: undefined, headerSort: undefined, pageNum: 1 }));
  });
  it('撤权后不再提交原仓库、数量和非白名单表头条件', async () => {
    const { find } = await mount('accessory');
    const table = find('table');
    mocks.denied.add('basicWarehouse.code');
    mocks.denied.add('noticeAccessory.quantity');
    table.query.headerFilters = [{ field: 'warehouseIdLabel', value: '仓' }, { field: 'id', value: '7' }];
    table.query.headerSort = { field: 'totalQuantity', asc: false };
    table.onQueryChange();
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/notice/accessory/page',
      expect.objectContaining({ headerFilters: undefined, headerSort: undefined }));
  });
  it('导出使用已执行的筛选，重置保留每页条数', async () => {
    const { root, find } = await mount();
    const base = { status: 'APPROVED', sourceType: 'process', keyword: 'X-', startDate: '2026-12-25', endDate: '2026-12-28' };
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
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/notice/fabric/page', expect.objectContaining({ ...where, pageNum: 2 }));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/notice/fabric/exports', expect.objectContaining({ ...where, pageNum: 1 }));
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith(
      '/admin/notice/fabric/page',
      expect.objectContaining({
        keyword: undefined,
        status: undefined,
        startDate: undefined,
        endDate: undefined,
        extensionFilter: undefined,
        sourceType: undefined,
        pageNum: 1,
        pageSize: 20,
      })
    );
  });
  it('明细组、状态和操作权限独立，隐藏相关总数及动作', async () => {
    mocks.denied.add('noticeFabric.lines');
    mocks.denied.add('noticeFabric.status');
    mocks.denied.add('notice:fabric:history');
    const { root, find } = await mount();
    expect(content(root)).not.toMatch(/审核|转领料|配库|变更记录|导入/);
    const keys = find('operator')['model-value'].map((column: { dataIndex: string }) => column.dataIndex);
    expect(keys).not.toContain('totalQuantity');
    expect(keys).not.toContain('status');
    expect(keys).toContain('sourceIdLabel');
    expect(keys).not.toContain('sourceId');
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
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/notice/fabric/page', expect.objectContaining({ startDate: undefined, endDate: undefined }));
    expect(find('table')['data-source'][0].number).toBe(approved.number);
  });
});
