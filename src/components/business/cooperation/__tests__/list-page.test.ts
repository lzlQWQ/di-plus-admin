import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import List from '/@/components/business/cooperation/list.vue';

const mocks = vi.hoisted(() => ({ page: vi.fn(), open: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.page, postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (perm: string) => !mocks.denied.has(perm),
    canEditField: () => true,
    canViewField: (name: string, field: string) => !mocks.denied.has(name + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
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
vi.mock('/@/components/business/cooperation/components/entry-field.vue', () => ({ default: container('reference') }));
vi.mock('/@/components/business/cooperation/CooperationExcel.vue', () => ({ default: container('excel') }));
vi.mock('/@/components/business/cooperation/adjustment/form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ open: (id: string) => mocks.open('adjustment', ctx.attrs.kind, id) });
      return () => null;
    },
  }),
}));
vi.mock('/@/components/business/cooperation/form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ open: (args: object) => mocks.open(ctx.attrs.kind, args) });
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
const approved = { id: '9007199254740993123', number: 'X-002', version: 0, status: 'APPROVED' };
const data = (number: string) => ({ data: { list: [{ ...approved, number }], total: 100 } });
let cleanup: (() => void) | undefined;
async function mount() {
  const app = renderer.createApp(List, { kind: 'process' });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'form',
    'form-item',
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
    'menu',
    'menu-item',
  ])
    app.component('a-' + name, container(name));
  app.component(
    'a-dropdown',
    defineComponent({
      setup(_, ctx) {
        return () => h('dropdown', ctx.attrs, [ctx.slots.default?.(), ctx.slots.overlay?.()]);
      },
    })
  );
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
});
afterEach(() => cleanup?.());
describe('外协列表交互', () => {
  it('表头使用关联名称和单列排序，导出沿用查询快照且重置清空列条件', async () => {
    const { find, root } = await mount();
    const table = find('table');
    expect(table.columns.find((column: { dataIndex: string }) => column.dataIndex === 'factoryName').headerQuery).toBe(true);
    const headers = { headerFilters: [{ field: 'factoryName', value: '星云' }], headerSort: { field: 'totalQuantity', asc: false } };
    Object.assign(table.query, headers);
    table.onQueryChange();
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/cooperation/process/page', expect.objectContaining({ ...headers, pageNum: 1 }));
    expect(find('excel').query).toMatchObject(headers);
    await click(root, '重置');
    expect(find('excel').query).toMatchObject({ headerFilters: undefined, headerSort: undefined });
  });
  it('仅单选已审原单后可进入调整记录，长主键保持原文', async () => {
    const { find, root } = await mount();
    expect(all(root).find((el) => el.props.onClick && content(el).trim() === '调整与合同')?.props.disabled).toBe(true);
    find('table').rowSelection.onChange([approved.id]);
    await settle();
    await click(root, '调整与合同');
    expect(mocks.open).toHaveBeenCalledWith('adjustment', 'process', approved.id);
  });
  it('调整状态不可见时不渲染入口', async () => {
    mocks.denied.add('cooperationProcess.adjustmentStatus');
    const { root } = await mount();
    expect(content(root)).not.toContain('调整与合同');
  });
  it('默认条件、动态筛选、翻页与导出使用相同查询快照，重置保留每页条数', async () => {
    const { find, root } = await mount();
    find('filters').onChange('{"quantity":["0"]}');
    find('defaults').onApply({ status: 'APPROVED', keyword: 'X-', beginDate: '2026-12-25', endDate: '2026-12-28' });
    await settle();
    const filters = { status: 'APPROVED', keyword: 'X-', startDate: '2026-12-25', endDate: '2026-12-28', extensionFilter: '{"quantity":["0"]}' };
    expect(find('excel').query).toMatchObject(filters);
    find('input')['onUpdate:value']('未提交');
    find('pagination').onChange(1, 20);
    await settle();
    find('pagination').onChange(2, 20);
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/cooperation/process/page', expect.objectContaining({ ...filters, pageNum: 2, pageSize: 20 }));
    await click(root, '重置');
    expect(find('excel').query).toMatchObject({
      status: undefined,
      keyword: undefined,
      startDate: undefined,
      endDate: undefined,
      extensionFilter: undefined,
    });
    expect(find('pagination').current).toBe(1);
    expect(find('pagination')['page-size']).toBe(20);
  });
  it('查询时较早的响应最后返回也不可覆盖新结果', async () => {
    const { find } = await mount();
    let release!: (value: unknown) => void;
    mocks.page.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    find('form').onFinish();
    find('input')['onUpdate:value']('X-');
    find('form').onFinish();
    await settle();
    release(data('过期'));
    await settle();
    expect(find('table')['data-source'][0].number).toBe(approved.number);
    expect(find('excel').query.keyword).toBe('X-');
  });
  it('已审加工单直接转入库；无领料权限不展示入口，人员无权不返回可恢复列', async () => {
    mocks.denied.add('cooperation:fabricpick:transfer');
    mocks.denied.add('systemUser.realName');
    const { find, root } = await mount();
    expect(content(root)).not.toContain('外协领面料单');
    expect(find('operator')['model-value'].map((c: { dataIndex: string }) => c.dataIndex)).not.toContain('employeeName');
    find('table').rowSelection.onChange([approved.id]);
    await settle();
    await click(root, '外协入库单');
    expect(mocks.open).toHaveBeenCalledWith('processin', { sourceId: approved.id, sourceName: approved.number });
    const receipt = () => all(root).find((el) => el.type === 'editor' && el.props.kind === 'processin')!;
    const initial = receipt();
    await initial.props.onSaved();
    await settle();
    expect(receipt()).toBe(initial);
    expect(find('table').rowSelection.selectedRowKeys).toEqual([approved.id]);
    expect(mocks.open).toHaveBeenCalledOnce();
  });
});
