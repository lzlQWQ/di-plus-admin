import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import { routerKey, routeLocationKey, type Router, type RouteLocationNormalizedLoaded } from 'vue-router';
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
vi.mock('/@/components/business/mps/source-picker.vue', () => ({ default: container('picker') }));
vi.mock('/@/components/business/product/usage-link', () => ({ useUsageLink: vi.fn() }));

vi.mock('../form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ showModal: (...args: unknown[]) => mocks.open(...args) });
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
async function mount(query: Record<string, string> = {}) {
  const app = renderer.createApp(List);
  const replace = vi.fn();
  app.provide(routerKey, { replace } as unknown as Router);
  app.provide(routeLocationKey, { path: '/business/quality/finished/list', query } as unknown as RouteLocationNormalizedLoaded);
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
  return { root, replace, find: (name: string) => all(root).find((el) => el.type === name)!.props };
}
beforeEach(() => {
  mocks.denied.clear();
  mocks.page.mockReset().mockResolvedValue(data(approved.number));
  mocks.open.mockClear();
  mocks.post.mockReset().mockResolvedValue({});
});
afterEach(() => cleanup?.());

describe('成品检验列表', () => {
  it('审核姓名列只受本业务审计字段控制', async () => {
    mocks.denied.add('system:user:query');
    mocks.denied.add('systemUser.realName');
    const { find } = await mount();
    expect(find('operator')['model-value'].map((c: { dataIndex: string }) => c.dataIndex)).toContain('approvedName');
  });
  it('无成品检验审核人查看权时隐藏姓名', async () => {
    mocks.denied.add('finishedInspection.approvedName');
    const { find } = await mount();
    expect(find('operator')['model-value'].map((c: { dataIndex: string }) => c.dataIndex)).not.toContain('approvedName');
  });
  it('打印权限独立于导出，制单汇总使用单独参数并复核产前图字段', async () => {
    mocks.denied.add('quality:finished:print');
    mocks.denied.add('finishedInspection.prenatalImages');
    const { root, find } = await mount();
    expect(content(root)).not.toContain('打印');
    const fields = find('operator')['model-value'].map((c: { dataIndex: string }) => c.dataIndex);
    expect(fields).not.toContain('hasPrenatal');
    await click(root, '制单汇总导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/quality/finished/exports', expect.objectContaining({ groupByMps: true }));
  });
  it('样品单跳转独立于制单授权，按来源限制检验列表', async () => {
    mocks.denied.add('mps:order:query');
    const { root } = await mount({ sampleId: approved.id });
    expect(mocks.page).toHaveBeenCalledWith('/admin/quality/finished/page', expect.objectContaining({ sampleId: approved.id }));
    expect(content(root)).toContain('样单送检');
    expect(content(root)).not.toContain('新建');
  });
  it('缺失样单配码授权时拒绝样单范围查询', async () => {
    mocks.denied.add('finishedInspection.sampleLineId');
    await mount({ sampleId: approved.id });
    expect(mocks.page).not.toHaveBeenCalled();
  });
  it('从制单发起检验时限定制单与生产订单，防止从其他制单误带入', async () => {
    const query = { mpsId: approved.id, productionId: approved.productionId, create: '1' };
    const { find, replace } = await mount(query);
    expect(mocks.page).toHaveBeenCalledWith('/admin/quality/finished/page', expect.objectContaining({ mpsId: approved.id }));
    expect(replace).toHaveBeenCalledWith({
      path: '/business/quality/finished/list',
      query: { mpsId: approved.id, productionId: approved.productionId },
    });
    const picker = find('picker');
    expect(picker['fixed-order']).toBe(true);
    picker.onPick({ id: '1' }, [{ id: '3' }]);
    expect(mocks.open).not.toHaveBeenCalled();
    picker.onPick({ id: approved.id }, [{ id: '3' }]);
    expect(mocks.open).toHaveBeenCalledWith(undefined, { mpsId: approved.id, mpsLineId: '3' });
  });
  it('无生产制单配码查看权限时不请求列表或选择器', async () => {
    mocks.denied.add('finishedInspection.mpsLineId');
    const { root } = await mount({ mpsId: approved.id, create: '1' });
    expect(all(root).some((t) => t.type === 'picker')).toBe(false);
    expect(mocks.page).not.toHaveBeenCalled();
  });
  it('无状态或不良数量查看权时隐藏列和依赖操作', async () => {
    mocks.denied.add('finishedInspection.status');
    mocks.denied.add('finishedInspection.badQty');
    const { root, find } = await mount();
    expect(content(root)).not.toMatch(/审核|作废|变更记录/);
    const keys = find('operator')['model-value'].map((c: { dataIndex: string }) => c.dataIndex);
    expect(keys).not.toContain('status');
    expect(keys).not.toContain('badQty');
  });
  it('缺少生产订单客户、实检件数或合格判定权限，隐藏新建、审核与派生结果', async () => {
    mocks.denied.add('productionOrder.partyId');
    mocks.denied.add('finishedInspection.qualified');
    mocks.denied.add('finishedInspection.inspectionQty');
    const { root, find } = await mount();
    expect(content(root)).not.toContain('新建');
    expect(all(root).some((item) => item.type === 'button' && content(item) === '审核')).toBe(false);
    const keys = find('operator')['model-value'].map((c: { dataIndex: string }) => c.dataIndex);
    expect(keys).not.toContain('passed');
    expect(keys).not.toContain('goodQty');
  });
  it('动态字段与日期按已查询条件导出，重置后清理筛选', async () => {
    const { root, find } = await mount();
    find('filters').onChange('{"field":"value"}');
    find('range-picker').onChange(null, ['2026-12-01', '2026-12-31']);
    await settle();
    find('filters').onChange('{}');
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith(
      '/admin/quality/finished/exports',
      expect.objectContaining({ startDate: '2026-12-01', endDate: '2026-12-31', extensionFilter: '{"field":"value"}' })
    );
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith(
      '/admin/quality/finished/page',
      expect.objectContaining({ startDate: undefined, endDate: undefined, extensionFilter: undefined })
    );
  });
});
