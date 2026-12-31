import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import * as VueRuntime from 'vue';
import BomAdjustment from '../components/bom-adjustment.vue';
import { PAGE_SIZE } from '/@/constants/common-const';
import ProductionList from '../list.vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

for (const [view, relative] of [[BomAdjustment, '../components/bom-adjustment.vue'], [ProductionList, '../list.vue']] as const) {
  const component = view as unknown as Record<string, unknown>;
  if (component.render || !component.ssrRender) continue;
  const filename = fileURLToPath(new URL(relative, import.meta.url));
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
  current: true,
  preview: vi.fn(),
  plan: vi.fn(),
  busy: vi.fn(),
  issue: vi.fn(),
  reloadOrder: vi.fn(),
  adjust: vi.fn(),
  refresh: vi.fn(),
  detail: vi.fn(),
  warning: vi.fn(),
}));
vi.mock('/@/api/business/order/material-plan/material-plan-api', () => ({ queryPlan: api.plan }));
vi.mock('/@/components/business/material/pricing/preview.vue', () => ({
  default: VueRuntime.defineComponent({
    setup(_, { expose }) {
      expose({ open: api.preview });
      return () => null;
    },
  }),
}));
vi.mock('/@/views/business/mps/order/access', () => ({
  useMpsAccess: () => ({
    transfer: () => true,
    batchIssue: () => false,
    splitSuit: () => false,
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
vi.mock('vue-router', () => ({ useRouter: () => ({}) }));
vi.mock('/@/api/business/track/track-model', () => ({ access: () => ({ view: () => false }) }));
vi.mock('/@/api/business/tasks/tasks-model', () => ({ taskAccess: () => ({ view: () => false }) }));
vi.mock('../production-files.vue', () => ({ default: () => null }));
vi.mock('../production-review.vue', () => ({ default: () => null }));
vi.mock('../components/finished-holds.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/mps/order/components/suit-issue.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/mps/order/components/batch-issue.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/order/list.vue', () => ({
  default: VueRuntime.defineComponent({
    setup(_, { expose, slots }) {
      expose({ reloadOrder: api.reloadOrder });
      return () => VueRuntime.h('orders', slots.related?.({ target: source, blocked: false }));
    },
  }),
}));
vi.mock('/@/views/business/mps/order/form.vue', () => ({
  default: VueRuntime.defineComponent({
    emits: ['reloadList'],
    setup(_, { expose, emit }) {
      expose({ showModal: api.issue });
      return () => VueRuntime.h('button', { onClick: () => emit('reloadList', '914') }, '保存制单');
    },
  }),
}));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current, readSaveFailure: (error: { code?: number }) => error }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, success: vi.fn() }, Modal: { confirm: vi.fn() } }));

const source = { id: '811111111111111111', orderNo: 'DD-001', status: 'APPROVED', version: 2 };
const line = { id: '822222222222222222', itemId: '1', materialId: '2', materialCode: 'ML-1', quantity: '2', lossRate: '5', price: '999' };
function planLine(id: string, version = 2, rate = '5') {
  return {
    sourceOrderId: source.id, sourceOrderVersion: version, sourceBomId: line.id, sourceLineIds: [id],
    singleQty: line.quantity, lossRate: rate, orderQty: '10', plannedQty: rate === '5' ? '21' : '20',
    pendingQty: '0', purchasedQty: '0', offsetQty: '0', issuedQty: '0', confirmed: false, approved: false,
    itemId: line.materialId, spec: 'A', colorCode: 'C', unitName: '米', accessoryFlag: false, purchaseClosed: false,
  };
}
function planData(version = 2, rate = '5') {
  return { ...source, version, partialApproved: false, approved: false, lines: [planLine('3', version, rate), planLine('4', version, rate)] };
}
function orderData(version = 2, rate = '5') {
  return { ...source, version, orderDate: '2026-12-31', productionBom: [{ ...line, lossRate: rate, accessoryFlag: false, unitName: '米' }] };
}
function mount(planMode = false) {
  const root = node('root');
  const props = planMode ? { plan: planData(), selected: [planLine('3')], onBusy: api.busy } : { target: source };
  const app = renderer.createApp(BomAdjustment, { ...props, blocked: false });
  app.provide(VueRuntime.ssrContextKey, { modules: new Set() });
  for (const name of ['button', 'space', 'modal', 'alert', 'input-number']) app.component('a-' + name, container(name));
  app.directive('privilege', {});
  app.mount(root);
  return root;
}
beforeEach(() => {
  vi.clearAllMocks();
  api.denied.clear();
  api.current = true;
  api.detail.mockResolvedValue({ data: { ...source, productionBom: [line] } });
  api.plan.mockReset().mockResolvedValue({ data: { list: [planData()] } });
  api.refresh.mockResolvedValue({ data: 0 });
  api.adjust.mockResolvedValue({ data: 1 });
});

describe('生产订单用料调整与制单同步', () => {
  it('下达制单后按来源生产订单刷新，保留子窗并忽略过期会话回调', async () => {
    const root = node('root');
    const app = renderer.createApp(ProductionList);
    app.provide(VueRuntime.ssrContextKey, { modules: new Set() });
    app.component('a-button', container('button'));
    app.mount(root);
    await click(root, '下达制单');
    expect(api.issue).toHaveBeenCalledWith(undefined, source.id);
    await click(root, '保存制单');
    expect(api.reloadOrder).toHaveBeenCalledWith(source.id);
    expect(content(root)).toContain('保存制单');
    api.current = false;
    await click(root, '保存制单');
    expect(api.reloadOrder).toHaveBeenCalledOnce();
    app.unmount();
  });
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
  it('保存并刷新后保留窗口，按回读的版本和行键再次调整', async () => {
    const root = mount();
    await click(root, '调整用料并刷新制单');
    const inputs = () => all(root).filter(item => item.type === 'input-number');
    inputs()[0].props['onUpdate:value']('2.5');
    api.detail.mockResolvedValueOnce({ data: { ...source, version: 5, productionBom: [{ ...line, quantity: '2.500', id: '91' }] } });
    await settle();
    await click(root, '保存并刷新');
    expect(content(root)).toContain('已调整 0 行');
    expect(inputs()[0].props.value).toBe('2.500');
    inputs()[1].props['onUpdate:value']('1');
    api.detail.mockRejectedValueOnce({ response: { status: 403 } });
    await settle();
    await click(root, '保存并刷新');
    expect(api.adjust).toHaveBeenLastCalledWith({ id: source.id, version: 5, rows: [{ id: '91', lossRate: '1' }] });
    expect(all(root).find(row => row.type === 'modal')?.props.open).toBe(true);
    expect(all(root).some(row => row.type === 'alert' && row.props.message.includes('已保存用料'))).toBe(true);
    expect(inputs()).toHaveLength(0);
    const save = all(root).find(row => row.type === 'button' && content(row) === '保存并刷新')!;
    expect(save.props.disabled).toBe(true);
    await save.props.onClick();
    expect(api.adjust).toHaveBeenCalledTimes(2);
  });
  it('计划入口按完整用料件数匹配，应用零损耗后仅写指定变更，保存后继续按新版本操作', async () => {
    api.detail.mockResolvedValue({ data: orderData() });
    const root = mount(true);
    expect(content(root)).not.toContain('刷新制单用料');
    await click(root, '调整单耗与损耗');
    expect(api.busy).toHaveBeenLastCalledWith(true);
    expect(api.plan).toHaveBeenCalledWith({ orderId: source.id, pageNum: 1, pageSize: PAGE_SIZE });
    expect(content(root)).toContain('适用 2 行 · 合计 20 件');
    await click(root, '匹配阶梯损耗');
    const match = api.preview.mock.calls[0][0];
    expect(match.query).toEqual({ materialId: line.materialId, quantity: '20', singleQty: '2', spec: 'A', colorCode: 'C', unitName: '米', date: '2026-12-31' });
    expect(api.adjust).not.toHaveBeenCalled();
    match.apply('0');
    await settle();
    expect(content(root)).toContain('毛需求 42 → 40 米');
    api.detail.mockResolvedValueOnce({ data: orderData(3, '0') });
    api.plan.mockResolvedValueOnce({ data: { list: [planData(3, '0')] } });
    await click(root, '保存并刷新');
    expect(api.adjust).toHaveBeenCalledWith({ id: source.id, version: 2, rows: [{ id: line.id, lossRate: '0' }] });
    expect(content(root)).toContain('毛需求 40 → 40 米');
    expect(match.allowed()).toBe(false);
    await click(root, '关闭');
    expect(api.busy).toHaveBeenLastCalledWith(false);
  });
  it('缺阶段或查询权限不显示计划入口，损耗只读时不允许套用规则', async () => {
    api.denied.add('order:materialplan:query');
    expect(content(mount(true))).not.toContain('调整单耗与损耗');
    api.denied.clear();
    api.denied.add('productionOrderBom.write.lossRate');
    api.detail.mockResolvedValue({ data: orderData() });
    const root = mount(true);
    await click(root, '调整单耗与损耗');
    expect(content(root)).not.toContain('匹配阶梯损耗');
    expect(all(root).filter(row => row.type === 'input-number')[1].props.disabled).toBe(true);
  });
  it('计划页隐藏的规格、名称和色号不从生产订单补回，也不能通过试算查看', async () => {
    api.denied.add('materialPlanLine.spec');
    api.denied.add('materialPlanLine.itemName');
    api.denied.add('materialPlanLine.colorCode');
    const order = orderData();
    Object.assign(order.productionBom[0], { materialName: '不可见名称', specName: '不可见规格', colorNumber: '不可见色号' });
    api.detail.mockResolvedValue({ data: order });
    const root = mount(true);
    await click(root, '调整单耗与损耗');
    expect(content(root)).toContain('ML-1');
    expect(content(root)).not.toContain('不可见');
    expect(content(root)).not.toContain('匹配阶梯损耗');
  });
  it('试算期间单耗变更或会话失效时忽略迟到的匹配结果', async () => {
    api.detail.mockResolvedValue({ data: orderData() });
    const root = mount(true);
    await click(root, '调整单耗与损耗');
    await click(root, '匹配阶梯损耗');
    const fields = () => all(root).filter(row => row.type === 'input-number');
    fields()[0].props['onUpdate:value']('3');
    const match = api.preview.mock.calls[0][0];
    expect(match.allowed()).toBe(false);
    match.apply('7');
    await settle();
    expect(fields()[1].props.value).toBe('5');
    await click(root, '匹配阶梯损耗');
    api.current = false;
    api.preview.mock.calls[1][0].apply('8');
    await settle();
    expect(fields()[1].props.value).toBe('5');
    expect(api.adjust).not.toHaveBeenCalled();
  });
  it('未选中的配码已被抵扣或计划版本变化时保留原单且不可保存', async () => {
    api.detail.mockResolvedValue({ data: orderData() });
    const plan = planData();
    plan.lines[1].offsetQty = '1';
    api.plan.mockResolvedValueOnce({ data: { list: [plan] } }).mockResolvedValueOnce({ data: { list: [planData(3)] } });
    const root = mount(true);
    await click(root, '调整单耗与损耗');
    await click(root, '调整单耗与损耗');
    expect(api.warning).toHaveBeenCalledTimes(2);
    expect(content(root)).not.toContain('保存并刷新');
    expect(api.adjust).not.toHaveBeenCalled();
  });
  it('明细请求返回已更新的版本时关闭并要求刷新', async () => {
    api.detail.mockResolvedValue({ data: { ...source, version: 3, productionBom: [line] } });
    const root = mount();
    await click(root, '调整用料并刷新制单');
    expect(api.warning).toHaveBeenCalledOnce();
    expect(content(root)).not.toContain('保存并刷新');
  });
});
