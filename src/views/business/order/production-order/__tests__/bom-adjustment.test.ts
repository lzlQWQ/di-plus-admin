import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import BomAdjustment from '../components/bom-adjustment.vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const component = BomAdjustment as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../components/bom-adjustment.vue', import.meta.url));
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

const api = vi.hoisted(() => ({
  denied: new Set<string>(),
  adjust: vi.fn(),
  refresh: vi.fn(),
  detail: vi.fn(),
  warning: vi.fn(),
}));
vi.mock('/@/views/business/mps/order/access', () => ({
  useMpsAccess: () => ({
    can: (key: string) => !api.denied.has(key),
    view: (key: string) => !api.denied.has(key),
    snapshotView: (_group: string, key: string) => !api.denied.has(key),
  }),
}));
vi.mock('/@/api/business/order/order-api', () => ({ bomAdjustmentApi: api, orderApi: () => api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has(resource + '.write.' + key),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, success: vi.fn() }, Modal: { confirm: vi.fn() } }));

const source = { id: '811111111111111111', orderNo: 'DD-001', status: 'APPROVED', version: 2 };
const line = { id: '822222222222222222', itemId: '1', materialId: '2', materialCode: 'ML-1', quantity: '2', lossRate: '5', price: '999' };
function mount() {
  const root = node('root');
  const app = renderer.createApp(BomAdjustment, { target: source, blocked: false });
  app.provide(VueRuntime.ssrContextKey, { modules: new Set() });
  for (const name of ['button', 'space', 'modal', 'alert', 'input-number']) app.component('a-' + name, container(name));
  app.directive('privilege', {});
  app.mount(root);
  return root;
}
beforeEach(() => {
  vi.clearAllMocks();
  api.denied.clear();
  api.detail.mockResolvedValue({ data: { ...source, productionBom: [line] } });
  api.refresh.mockResolvedValue({ data: 0 });
  api.adjust.mockResolvedValue({ data: 1 });
});

describe('生产订单用料调整与制单同步', () => {
  it('接收授权或必要来源字段缺失时不显示操作', () => {
    api.denied.add('refreshBom');
    expect(content(mount())).not.toContain('刷新制单');
    api.denied.clear();
    api.denied.add('requiredQty');
    expect(content(mount())).not.toContain('刷新制单');
  });
  it('单独刷新只提交来源主键和版本', async () => {
    api.denied.add('order:productionorder:adjustBom');
    const root = mount();
    expect(content(root)).not.toContain('调整用料');
    await click(root, '刷新制单用料');
    await click(root, '确认刷新');
    expect(api.refresh).toHaveBeenCalledWith({ id: source.id, version: 2 });
    expect(api.detail).not.toHaveBeenCalled();
  });
  it('保留高精度单耗并去掉只读损耗及其他无关字段', async () => {
    api.denied.add('productionOrderBom.write.lossRate');
    const root = mount();
    await click(root, '调整用料并刷新制单');
    const [quantity, loss] = all(root).filter((row) => row.type === 'input-number');
    expect(loss.props.disabled).toBe(true);
    loss.props['onUpdate:value']('7');
    quantity.props['onUpdate:value']('2.00000001');
    await settle();
    await click(root, '保存并刷新');
    expect(api.adjust).toHaveBeenCalledWith({ id: source.id, version: 2, rows: [{ id: line.id, quantity: '2.00000001' }] });
  });
  it('明细请求返回已更新的版本时关闭并要求刷新', async () => {
    api.detail.mockResolvedValue({ data: { ...source, version: 3, productionBom: [line] } });
    const root = mount();
    await click(root, '调整用料并刷新制单');
    expect(api.warning).toHaveBeenCalledOnce();
    expect(content(root)).not.toContain('保存并刷新');
  });
});
