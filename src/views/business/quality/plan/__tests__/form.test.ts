import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ssrContextKey } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Form from '../form.vue';
const api = vi.hoisted(() => ({ detail: vi.fn(), history: vi.fn(), create: vi.fn(), update: vi.fn(), copy: vi.fn() }));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/quality/plan/plan-api', () => ({ qualityPlanApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (p: string) => !denied.has(p),
    canViewField: (r: string, k: string) => !denied.has(r + '.' + k),
    canEditField: (r: string, k: string) => !denied.has(r + '.' + k + '.edit'),
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    load: vi.fn(),
    dirty: { value: false },
    ready: { value: true },
    problem: { value: '' },
    validate: () => true,
    attach: (body: object) => ({ ...body, extensions: { memo: ['扩展字段'] } }),
    design: { markCopy: api.copy, actionConfig: vi.fn() },
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: container('category') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('customer') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('amount') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ resetChanges: vi.fn() });
      return () => h('panel', attrs, attrs.open ? [slots.extra?.(), slots.default?.(), slots.footer?.()] : []);
    },
  }),
}));
const source = {
  id: '90071992547409931',
  version: 0,
  name: '面料客户',
  kind: 'FABRIC',
  effectiveDate: '2026-12-01',
  requirement: '同缸抽检',
  customerId: '90071992547419999',
  customerName: '华东',
  tolerance: '0.100000',
  published: false,
};
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  denied.clear();
  vi.clearAllMocks();
});
async function mount(published = false) {
  const root = node('root');
  const app = renderer.createApp(Form);
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'spin',
    'alert',
    'card',
    'row',
    'col',
    'input',
    'input-number',
    'date-picker',
    'form',
    'form-item',
    'textarea',
    'space',
    'button',
    'empty',
    'list',
    'list-item',
  ])
    app.component('a-' + tag, container(tag));
  const view = app.mount(root) as InstanceType<typeof Form>;
  dispose = () => app.unmount();
  api.detail.mockResolvedValue({ data: { ...source, published } });
  api.history.mockResolvedValue({ data: [{ time: '2026-12-01', action: '创建草稿' }] });
  await settle();
  const draft = () => all(root).find((el) => el.type === 'panel')!.props.draft;
  return { root, view, draft };
}
describe('品质方案表单', () => {
  it.each(['90071992547419998', undefined])('保留历史客户名称，原客户停用后仍允许改选或清空 %s', async (replacement) => {
    const { root, view } = await mount();
    await view.showModal(source.id);
    const select = all(root).find((el) => el.type === 'customer')!.props;
    expect(select['historical-labels']).toEqual({ [source.customerId]: source.customerName });
    expect(select.disabled).toBe(false);
    select['onUpdate:value'](replacement);
    await click(root, '保存');
    expect(api.update).toHaveBeenCalledWith(
      { id: source.id, version: 0, customerId: replacement ?? null, extensions: { memo: ['扩展字段'] } },
      undefined
    );
  });
  it('草稿保留未改字段，仅送允许修改项与扩展值', async () => {
    denied.add('qualityPlan.requirement.edit');
    const { root, view, draft } = await mount();
    await view.showModal(source.id);
    Object.assign(draft(), { name: '更名', requirement: '越权内容', customerId: undefined });
    api.detail.mockResolvedValueOnce({ data: { ...source, version: 8, name: '更名', customerId: null } });
    await click(root, '保存');
    expect(api.update).toHaveBeenCalledWith(
      { id: source.id, version: 0, name: '更名', customerId: null, extensions: { memo: ['扩展字段'] } },
      undefined
    );
    expect(view.isOpen).toBe(true);
    expect(draft().name).toBe('更名');
    expect(draft().requirement).toBe(source.requirement);
    draft().name = '二次修改';
    api.detail.mockResolvedValueOnce({ data: { ...source, version: 12, name: '二次修改', published: true } });
    await click(root, '保存');
    expect(api.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: source.id, version: 8, name: '二次修改' }), undefined
    );
    expect(view.isOpen).toBe(true);
    expect(content(root)).not.toContain('保存');
  });
  it('保存完成但回读失败时保留面板并阻止使用旧版本重复提交', async () => {
    const { root, view, draft } = await mount();
    await view.showModal(source.id);
    draft().name = '待核对';
    api.detail.mockRejectedValueOnce(new Error('unavailable'));
    await click(root, '保存');
    expect(view.isOpen).toBe(true);
    expect(all(root).some((el) => el.type === 'alert' && String(el.props.message).includes('已保存'))).toBe(true);
    expect(all(root).some((el) => el.type === 'button' && content(el) === '保存')).toBe(false);
    expect(api.update).toHaveBeenCalledOnce();
  });
  it('已发布只读，历史入口单独授权', async () => {
    const { root, view } = await mount(true);
    await view.showModal(source.id);
    expect(content(root)).not.toContain('保存');
    await click(root, '变更记录');
    expect(api.history).toHaveBeenCalledWith(source.id);
    denied.add('quality:plan:history');
    await settle();
    expect(content(root)).not.toContain('变更记录');
  });
  it('复制换版要求重新选择生效日期，保留客户、清除主键和发布状态', async () => {
    const { root, view, draft } = await mount(true);
    await view.showModal(source.id, true);
    expect(draft()).not.toHaveProperty('effectiveDate');
    await click(root, '保存');
    expect(api.create).not.toHaveBeenCalled();
    draft().effectiveDate = '2027-01-01';
    const newId = '90071992547409999';
    api.create.mockResolvedValueOnce({ data: newId });
    api.detail.mockResolvedValueOnce({ data: { ...source, id: newId, version: 5, effectiveDate: '2027-01-01' } });
    await click(root, '保存');
    expect(api.copy).toHaveBeenCalled();
    const body = api.create.mock.calls[0][0];
    expect(body).toMatchObject({ effectiveDate: '2027-01-01', customerId: source.customerId });
    for (const k of ['id', 'published', 'version', 'customerName']) expect(body).not.toHaveProperty(k);
    expect(view.isOpen).toBe(true);
    expect(api.detail).toHaveBeenLastCalledWith(newId);
    draft().name = '新版调整';
    api.detail.mockResolvedValueOnce({ data: { ...source, id: newId, version: 6, name: '新版调整', effectiveDate: '2027-01-01' } });
    await click(root, '保存');
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.update).toHaveBeenCalledWith(expect.objectContaining({ id: newId, version: 5, name: '新版调整' }), undefined);
  });
  it('成品方案复制保留品牌和分类，历史名称不参与提交', async () => {
    const { root, view, draft } = await mount(true);
    const scoped = { ...source, kind: 'FINISHED', brandId: '9007199254742123', brandName: '春日', categoryId: '9007199254742124', categoryName: '童装' };
    api.detail.mockResolvedValue({ data: scoped });
    await view.showModal(source.id, true);
    const picker = all(root).find((el) => el.type === 'category')!;
    expect(picker.props['historical-label']).toBe('童装');
    draft().effectiveDate = '2027-01-01';
    await click(root, '保存');
    const body = api.create.mock.calls[0][0];
    expect(body).toMatchObject({ brandId: scoped.brandId, categoryId: scoped.categoryId });
    expect(body).not.toHaveProperty('brandName');
    expect(body).not.toHaveProperty('categoryName');
  });
  it('缺少品牌新增权时阻止复制为不限品牌的成品方案', async () => {
    denied.add('qualityPlanCreate.brandId.edit');
    const { view } = await mount(true);
    api.detail.mockResolvedValue({ data: { ...source, kind: 'FINISHED', brandId: '111' } });
    await view.showModal(source.id, true);
    expect(view.isOpen).toBe(false);
    expect(api.create).not.toHaveBeenCalled();
  });
  it('无客户来源权限不可把专用方案复制成全局方案', async () => {
    denied.add('customer:archive:query');
    const { view } = await mount(true);
    await view.showModal(source.id, true);
    expect(view.isOpen).toBe(false);
    expect(api.create).not.toHaveBeenCalled();
  });
  it('复制旧版抽检档位，保留接收上限零值并只允许保存有效组合', async () => {
    const { root, view, draft } = await mount();
    const base = { samplingLevel: 'II', qualityLevel: '2.5', firstQty: 2, lastQty: 8, sampleQty: 2, acceptLimit: 0, rejectLimit: 1 };
    await view.showModal(undefined, true, base);
    expect(draft()).toEqual({ ...base, kind: 'AQL' });
    expect(all(root).some((el) => el.type === 'customer')).toBe(false);
    Object.assign(draft(), { name: '新档位', effectiveDate: '2027-01-01', rejectLimit: 2 });
    await click(root, '保存');
    expect(api.create).not.toHaveBeenCalled();
    draft().rejectLimit = 1;
    await click(root, '保存');
    expect(api.create.mock.calls[0][0]).toMatchObject({ ...base, kind: 'AQL' });
  });
});
