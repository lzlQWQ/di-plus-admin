import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import List from '../list.vue';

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
vi.mock('/@/components/support/excel-import/ExcelImport.vue', () => ({ default: container('document-import') }));

vi.mock('../form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ showModal: (id?: string) => mocks.open(id) });
      return () => h('editor', ctx.attrs);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));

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
  productionId: '12',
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
  mocks.page.mockReset().mockResolvedValue(data(approved.number));
  mocks.open.mockClear();
  mocks.post.mockReset().mockResolvedValue({});
});
afterEach(() => cleanup?.());

describe('生产制单列表', () => {
  it.each([true, false, undefined])('独立制单只在公司明确开启后可操作，列表开关为 %s', async (enabled) => {
    mocks.page.mockResolvedValueOnce({ data: { ...data(approved.number).data, reverseOrderEnabled: enabled } });
    const { root } = await mount();
    const button = all(root).find((el) => el.type === 'button' && content(el).includes('独立制单并生成订单'))!;
    expect(button.props.disabled).toBe(enabled !== true);
    if (enabled !== true) {
      expect(button.props.title).toContain(enabled === false ? '未开启' : '未能确认');
      await button.props.onClick();
      expect(mocks.post).not.toHaveBeenCalled();
    }
  });

  it.each([true, false])('开裁字段查看权为 %s 时列与两个专属按钮同步裁剪', async (visible) => {
    if (!visible) mocks.denied.add('mpsOrder.cutAllowedFlag');
    mocks.page.mockResolvedValueOnce({ data: { total: 2, list: [false, true].map((cutAllowedFlag, index) => ({
      ...approved, id: String(index + 1), totalQuantity: '2', cutAllowedFlag, cutAllowanceRequired: true,
    })) } });
    const { root, find } = await mount();
    expect(find('table').columns.some((col: { dataIndex: string }) => col.dataIndex === 'cutAllowedFlag')).toBe(visible);
    for (const action of ['允许开裁', '取消开裁']) {
      expect(all(root).some(el => el.type === 'button' && content(el).trim() === action)).toBe(visible);
    }
  });
  it('公司停用开裁许可后只能撤回旧许可，不再展示允许入口', async () => {
    mocks.page.mockResolvedValueOnce({ data: { total: 1, list: [{ ...approved, cutAllowedFlag: true, cutAllowanceRequired: false }] } });
    const { root } = await mount();
    expect(content(root)).toContain('取消开裁');
    expect(all(root).some(el => el.type === 'button' && content(el).trim() === '允许开裁')).toBe(false);
  });
  it('公司开启也不能代替独立制单权限', async () => {
    mocks.denied.add('mps:order:reverseOrder');
    mocks.page.mockResolvedValueOnce({ data: { ...data(approved.number).data, reverseOrderEnabled: true } });
    const { root } = await mount();
    expect(content(root)).not.toContain('独立制单并生成订单');
  });
  it('动态字段导入权不能用于整单创建', async () => {
    mocks.denied.add('mps:order:importDocument');
    const { root } = await mount();
    expect(content(root)).not.toContain('整单导入');
  });
  it('制单整单导入同步裁剪备注与工序纠错列', async () => {
    mocks.denied.add('mpsOrderCreate.write.remark');
    mocks.denied.add('processOperation.code');
    const { find } = await mount();
    expect(find('document-import').columns.map((column: { field: string }) => column.field)).toEqual([
      'productionNo', 'date', 'dueDate', 'lines', 'extensions',
    ]);
  });
  it('无转单权也能查列表，不发起生产订单来源请求或显示入口', async () => {
    mocks.denied.add('order:productionorder:transfer');
    const { root } = await mount();
    expect(all(root).some((t) => t.type === 'reference')).toBe(false);
    expect(content(root)).not.toContain('从生产订单下达');
    expect(mocks.page).toHaveBeenCalledTimes(1);
  });
  it('动态字段与日期按已查询条件导出，重置后清理筛选', async () => {
    const { root, find } = await mount();
    find('filters').onChange('{"field":"value"}');
    find('range-picker').onChange(null, ['2026-12-01', '2026-12-31']);
    await settle();
    find('filters').onChange('{}');
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith(
      '/admin/mps/order/exports',
      expect.objectContaining({ startDate: '2026-12-01', endDate: '2026-12-31', extensionFilter: '{"field":"value"}' })
    );
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith(
      '/admin/mps/order/page',
      expect.objectContaining({ startDate: undefined, endDate: undefined, extensionFilter: undefined })
    );
  });
  it('表头按生产单号和状态筛选、数量排序，翻页及导出沿用已执行的条件', async () => {
    const { root, find } = await mount();
    const table = find('table');
    expect(table.columns.map((c: { dataIndex: string }) => c.dataIndex)).toContain('productionNo');
    expect(table.columns.every((c: { headerQuery: boolean }) => c.headerQuery === true)).toBe(true);
    const headers = {
      headerFilters: [{ field: 'productionNo', value: 'SC-01' }, { field: 'status', value: '已审核' }],
      headerSort: { field: 'totalQuantity', asc: false },
    };
    Object.assign(table.query, headers);
    table.onQueryChange();
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/mps/order/page', expect.objectContaining({ pageNum: 1, ...headers }));
    find('pagination').onChange(2, table.query.pageSize);
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/mps/order/page', expect.objectContaining({ pageNum: 2, ...headers }));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/mps/order/exports', expect.objectContaining(headers));
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith(
      '/admin/mps/order/page',
      expect.objectContaining({ pageNum: 1, headerFilters: undefined, headerSort: undefined })
    );
  });
  it('无状态或数量权时隐藏列、日志和审核操作', async () => {
    mocks.denied.add('mpsOrder.status');
    mocks.denied.add('mpsOrder.quantity');
    const { root, find } = await mount();
    expect(content(root)).not.toMatch(/审核|作废|删除|变更记录/);
    const keys = find('operator')['model-value'].map((col: { dataIndex: string }) => col.dataIndex);
    expect(keys).not.toContain('status');
    expect(keys).not.toContain('totalQuantity');
  });
  it('切换订单后，前一查询的迟到响应不能覆盖当前列表', async () => {
    const { find } = await mount();
    let release!: (v: unknown) => void;
    mocks.page.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    find('reference')['onUpdate:value']('24');
    find('reference').onChange();
    find('reference')['onUpdate:value']('35');
    find('reference').onChange();
    await settle();
    release(data('旧结果'));
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/mps/order/page', expect.objectContaining({ productionId: '35' }));
    expect(find('table')['data-source'][0].number).toBe(approved.number);
  });
});
