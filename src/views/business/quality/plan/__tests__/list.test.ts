import { afterEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';
const api = vi.hoisted(() => ({ page: vi.fn(), copies: vi.fn(), match: vi.fn(), publish: vi.fn(), exportExcel: vi.fn(), confirm: vi.fn(), baselines: vi.fn() }));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/quality/plan/plan-api', () => ({ qualityPlanApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (c: string, k: string) => !denied.has(c + '.' + k),
    canEditField: () => true,
  }),
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { success: vi.fn(), warning: vi.fn() },
  Modal: { confirm: api.confirm },
}));
vi.mock('@ant-design/icons-vue', () => ({ SearchOutlined: () => null, ReloadOutlined: () => null, PlusOutlined: () => null }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('amount') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: container('category') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('customer') }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: container('panel') }));
vi.mock('../form.vue', () => ({ default: { setup: () => ({ requestClose: () => true }), render: () => null } }));
const row = { id: '9007199254741000', version: 0, published: false, name: '辅料检验' };
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  denied.clear();
  vi.clearAllMocks();
});
async function mount(published = false) {
  api.page.mockResolvedValue({ data: { list: [published ? { ...row, kind: 'FABRIC', published } : row], total: 1 } });
  api.baselines.mockResolvedValue({ data: [] });
  const root = node('root');
  const app = renderer.createApp(List);
  app.directive('privilege', {});
  for (const name of ['form', 'date-picker', 'form-item', 'row', 'button', 'input', 'space', 'card', 'pagination', 'alert', 'tag', 'spin'])
    app.component('a-' + name, container(name));
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  const props = (name: string) => all(root).find((item) => item.type === name)!.props;
  return { root, props };
}
describe('品质方案列表', () => {
  it('导出沿用最近已查询条件，保留草稿布尔值和动态筛选，重置后清空', async () => {
    const { root, props } = await mount();
    props('filters').onApplyDefaults({ keyword: '辅料', kind: 'ACCESSORY', published: 'false' }, '{"ext_1":["厚"]}');
    await settle();
    const applied = api.page.mock.lastCall![0];
    expect(applied).toMatchObject({ keyword: '辅料', kind: 'ACCESSORY', published: false, extensionFilter: '{"ext_1":["厚"]}' });
    props('input')['onUpdate:value']('尚未查询');
    await click(root, '导出');
    expect(api.exportExcel).toHaveBeenCalledWith(applied);
    await click(root, '重置');
    expect(api.page.mock.lastCall![0]).toMatchObject({ keyword: undefined, kind: undefined, published: undefined, extensionFilter: undefined });
  });
  it('试算沿用品牌和款号分类，切换条件清除上次结果', async () => {
    const { root, props } = await mount();
    api.match.mockResolvedValue({ data: { ...row, name: '童装春季版', kind: 'FINISHED' } });
    props('category')['onUpdate:value']('9007199254741999');
    const brand = all(root).find((item) => item.type === 'customer' && item.props.type === 'productBrand')!;
    brand.props['onUpdate:value']('9007199254742000');
    await click(root, '送检日试算');
    props('date-picker')['onUpdate:value']('2026-12-30');
    await settle();
    await click(root, '匹配方案');
    expect(api.match).toHaveBeenCalledWith({
      kind: 'FINISHED',
      inspectionDate: '2026-12-30',
      categoryId: '9007199254741999',
      brandId: '9007199254742000',
      customerId: undefined,
    });
    expect(content(root)).toContain('童装春季版');
    props('date-picker')['onUpdate:value']('2026-12-31');
    await settle();
    expect(content(root)).not.toContain('童装春季版');
  });
  it('批量换版只送来源主键、版本及目标范围', async () => {
    const { root, props } = await mount(true);
    props('table').rowSelection.onChange([row.id]);
    await settle();
    api.copies.mockResolvedValue({ data: ['89'] });
    await click(root, '批量换版');
    const customer = all(root).find((el) => el.type === 'customer' && el.props.placeholder === '选择目标客户')!;
    customer.props['onUpdate:value']('71');
    props('date-picker')['onUpdate:value']('2027-01-01');
    await settle();
    await click(root, '创建草稿');
    expect(api.copies).toHaveBeenCalledWith({ rows: [{ id: row.id, version: 0 }], customerId: '71', effectiveDate: '2027-01-01' });
    await settle();
    expect(content(root)).toContain('打开第 1 份草稿');
    expect(content(root)).not.toContain('创建草稿');
    expect(api.copies).toHaveBeenCalledOnce();
  });
  it('发布先确认，权限变化后旧确认失效', async () => {
    const { root, props } = await mount();
    props('table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '发布');
    expect(api.publish).not.toHaveBeenCalled();
    denied.add('quality:plan:publish');
    await settle();
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.publish).not.toHaveBeenCalled();
  });
  it('只发布选中的可见草稿一次，成功后刷新', async () => {
    const { root, props } = await mount();
    props('table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '发布');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.publish).toHaveBeenCalledTimes(1);
    expect(api.publish).toHaveBeenCalledWith(row);
    expect(api.page).toHaveBeenCalledTimes(2);
  });
  it('旧版档位默认 II 和 2.5，任一档位字段或来源权限撤回就收起对应控件', async () => {
    const { root } = await mount();
    await click(root, '旧版档位');
    expect(api.baselines).toHaveBeenCalledWith('II', '2.5');
    denied.add('qualityPlan.rejectLimit');
    denied.add('customer.name');
    await settle();
    expect(content(root)).not.toContain('旧版档位');
    expect(all(root).some((item) => item.type === 'customer' && item.props.type === 'customer')).toBe(false);
    expect(all(root).some((item) => item.type === 'customer' && item.props.type === 'productBrand')).toBe(true);
  });
});
