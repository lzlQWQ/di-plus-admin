import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';

const api = vi.hoisted(() => ({ page: vi.fn(), put: vi.fn(), success: vi.fn(), current: true }));
const denied = reactive(new Set<string>());
vi.mock('/@/lib/axios', () => ({ getRequest: api.page, putRequest: api.put }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (op: string) => !denied.has(op),
    canViewField: (module: string, field: string) => !denied.has(module + '.' + field),
  }),
}));
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/plan', query: {} }), useRouter: () => ({}) }));
vi.mock('ant-design-vue', () => ({ message: { success: api.success }, theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('@ant-design/icons-vue', () => ({ SearchOutlined: () => null, ReloadOutlined: () => null, LeftOutlined: () => null }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: container('tools') }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/source-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/business/order/form.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/supply/list.vue', () => ({ default: () => null }));
vi.mock('/@/api/business/order/order-api', () => ({
  kinds: { fabricRequisition: { perm: 'req' }, fabricPurchase: { perm: 'buy' } },
}));
vi.mock('/@/api/business/supply/supply-meta', () => ({ configs: { Hold: { title: '库存抵扣' } } }));
vi.mock('/@/components/business/order/components/cross-transfer', () => ({
  planTargets: ['Hold'],
  hasSupplyTarget: () => true,
  planOrigin: (rows: unknown[]) => rows.length === 1,
}));

const id = '9007199254740993123';
const page = (approved = false, approvalRequired = true, version = 0) => {
  const lines = [
    {
      sourceOrderId: id,
      sourceLineIds: ['1'],
      sourceBomId: '2',
      sourceOrderNo: 'MO-01',
      itemId: '4',
      unitName: '米',
      remainingQty: '25',
      accessoryFlag: false,
    },
  ];
  return { data: { list: [{ id, orderNo: 'MO-01', version, approvalRequired, approved, lines }], total: 1 } };
};
let cleanup: () => void;
async function mount() {
  const app = renderer.createApp(List);
  for (const tag of [
    'form',
    'form-item',
    'input',
    'alert',
    'radio-group',
    'radio-button',
    'card',
    'row',
    'space',
    'button',
    'modal',
    'pagination',
    'tag',
    'empty',
    'result',
    'checkbox',
  ]) {
    app.component('a-' + tag, container(tag));
  }
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const find = (tag: string) => all(root).find((el) => el.type === tag)?.props;
  const button = (label: string) => all(root).find((el) => el.type === 'button' && content(el).trim() === label)?.props;
  async function selectDemand() {
    const table = all(root).find((el) => el.type === 'table' && el.props['row-selection'])!.props;
    table.onRowsChange(table['data-source']);
    await settle();
    table['row-selection'].onChange(['2/1']);
    await settle();
  }
  return { root, find, button, selectDemand };
}
beforeEach(() => {
  denied.clear();
  api.current = true;
  api.page.mockReset().mockImplementation(async () => page());
  api.put.mockReset().mockResolvedValue({ data: id });
});
afterEach(() => cleanup?.());

describe('整张订单物料计划审核', () => {
  it('查看明细时更新版本，限制申购直采但允许抵扣，审核一次后刷新放行', async () => {
    api.page
      .mockResolvedValueOnce(page(false, true, 0))
      .mockResolvedValueOnce(page(false, true, 1))
      .mockImplementation(async () => page(true, true, 2));
    const { root, find, button, selectDemand } = await mount();
    await selectDemand();
    expect(button('生成申购单')?.disabled).toBe(true);
    expect(button('直接采购')?.disabled).toBe(true);
    expect(button('库存抵扣')?.disabled).toBe(false);
    await click(root, '审核计划');
    expect(content(root)).toContain('整张物料计划');
    const confirm = find('modal')!.onOk;
    await Promise.all([confirm(), confirm()]);
    await settle();
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(api.put).toHaveBeenCalledWith('/admin/order/material-plan/approve', { id, version: 1 });
    expect(content(root)).toContain('计划已审核');
    await selectDemand();
    expect(button('生成申购单')?.disabled).toBe(false);
    expect(button('直接采购')?.disabled).toBe(false);
  });

  it('免审时保留历史撤审，失败后重新查询且不重放', async () => {
    api.page.mockImplementation(async () => page(true, false));
    api.put.mockRejectedValueOnce(new Error('存在采购占用'));
    const { root, find } = await mount();
    await click(root, '撤审计划');
    await find('modal')!.onOk();
    await settle();
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(api.put).toHaveBeenCalledWith('/admin/order/material-plan/unapprove', { id, version: 0 });
    expect(api.page).toHaveBeenCalledTimes(4);
    expect(api.success).not.toHaveBeenCalled();
    expect(content(root)).toContain('计划已审核');
  });

  it('状态缺权不展示原值，不按已审核放行', async () => {
    denied.add('materialPlan.approved');
    api.page.mockImplementation(async () => page(true));
    const { root, button, selectDemand } = await mount();
    await selectDemand();
    expect(content(root)).not.toContain('计划已审核');
    expect(button('撤审计划')).toBeUndefined();
    expect(button('直接采购')?.disabled).toBe(true);
  });

  it('免审公司未授新字段仍能进入手工转单，明细不展示无权查看的采购余料状态', async () => {
    denied.add('materialPlan.approvalRequired');
    denied.add('materialPlan.approved');
    denied.add('materialPlanLine.purchaseClosed');
    api.page.mockImplementation(async () => page(false, false));
    const { root, button, selectDemand } = await mount();
    await selectDemand();
    expect(button('审核计划')).toBeUndefined();
    expect(content(root)).not.toContain('计划免审');
    expect(button('生成申购单')?.disabled).toBe(false);
    expect(button('直接采购')?.disabled).toBe(false);
    const table = all(root).find((el) => el.type === 'table' && el.props['row-selection'])!.props;
    expect(table.columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'purchaseClosed' }));
  });

  it('有字段查看权但未收到审核要求时只允许刷新核对', async () => {
    api.page.mockImplementation(async () => {
      const result = page();
      Reflect.deleteProperty(result.data.list[0], 'approvalRequired');
      return result;
    });
    const { root, button, selectDemand } = await mount();
    await selectDemand();
    expect(content(root)).toContain('计划审核要求未加载');
    expect(button('审核计划')).toBeUndefined();
    expect(button('直接采购')?.disabled).toBe(true);
  });

  it('确认前撤权或切换会话不发写入请求', async () => {
    const { root, find, button } = await mount();
    await click(root, '审核计划');
    api.current = false;
    await find('modal')!.onOk();
    api.current = true;
    await click(root, '审核计划');
    const confirm = find('modal')!.onOk;
    denied.add('order:materialplan:approve');
    await confirm();
    await settle();
    expect(api.put).not.toHaveBeenCalled();
    expect(button('审核计划')).toBeUndefined();
    expect(find('modal')).toBeUndefined();
  });
});
