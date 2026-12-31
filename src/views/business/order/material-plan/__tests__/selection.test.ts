import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';

const api = vi.hoisted(() => ({ page: vi.fn(), start: vi.fn(), detail: vi.fn(), adjust: vi.fn(), put: vi.fn(), post: vi.fn(), success: vi.fn(), current: true }));
const denied = reactive(new Set<string>());
vi.mock('/@/lib/axios', () => ({ getRequest: api.page, putRequest: api.put, postRequest: api.post }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (op: string) => !denied.has(op),
    canViewField: (module: string, field: string) => !denied.has(module + '.' + field),
    canEditField: (module: string, field: string) => !denied.has(module + '.write.' + field),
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
vi.mock('/@/components/business/material/pricing/preview.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/mps/order/access', () => ({
  useMpsAccess: () => ({ can: () => true, view: () => true, snapshotView: () => true }),
}));
vi.mock('/@/components/business/order/form.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      expose({ startFromPlan: api.start, open: false });
      return () => null;
    },
  }),
}));
vi.mock('/@/components/business/supply/list.vue', () => ({ default: () => null }));
vi.mock('/@/api/business/order/order-api', () => ({
  isRequisition: (kind: string) => kind.endsWith('Requisition'),
  orderApi: () => ({ detail: api.detail }),
  bomAdjustmentApi: { adjust: api.adjust },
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
      sourceOrderVersion: version,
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
  app.directive('privilege', {});
  for (const tag of [
    'form',
    'form-item',
    'input-number',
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
  api.start.mockReset();
  api.detail.mockReset();
  api.adjust.mockReset();
  api.page.mockReset().mockImplementation(async () => page());
  api.put.mockReset().mockResolvedValue({ data: id });
  api.post.mockReset().mockResolvedValue({ data: id });
});
afterEach(() => cleanup?.());

describe('整张订单物料计划审核', () => {
  it('单行按分批数量生成采购草稿，过量时不转单，撤销数量权限后隐藏并清空', async () => {
    api.page.mockImplementation(async () => page(true, true, 2));
    const { root, find, button, selectDemand } = await mount();
    await selectDemand();
    const input = () => find('input-number');
    expect(input()?.placeholder).toBe('25');
    input()!['onUpdate:value']('25.00000001');
    await settle();
    expect(button('直接采购')?.disabled).toBe(true);
    expect(button('库存抵扣')?.disabled).toBe(false);
    input()!['onUpdate:value']('1.00000001');
    await settle();
    expect(content(root)).toContain('本次 1.00000001 米');
    await click(root, '直接采购');
    expect(api.start).toHaveBeenCalledWith([expect.objectContaining({
      sourceOrderId: id, sourceOrderVersion: 2, sourceLineIds: ['1'], sourceBomId: '2', quantity: '1.00000001',
    })]);
    denied.add('fabricPurchaseLineCreate.write.quantity');
    await settle();
    expect(button('直接采购')?.disabled).toBe(true);
    denied.add('fabricRequisitionLineCreate.write.quantity');
    await settle();
    expect(input()).toBeUndefined();
    denied.clear();
    await settle();
    expect(input()?.value).toBeUndefined();
  });
  it('调整用料保存后关闭时才重新读取需求，调整期间禁止重复开单', async () => {
    let version = 2;
    api.page.mockImplementation(async () => {
      const result = page(false, false, version);
      const order = result.data.list[0];
      Object.assign(order, { partialApproved: false });
      Object.assign(order.lines[0], {
        plannedQty: version === 2 ? '25' : '26', singleQty: '1', lossRate: version === 2 ? '0' : '4', orderQty: '25',
        purchasedQty: '0', issuedQty: '0', pendingQty: '0', offsetQty: '0', approved: false, confirmed: false, purchaseClosed: false,
      });
      return result;
    });
    api.detail.mockImplementation(async () => ({ data: {
      id, orderNo: 'MO-01', status: 'APPROVED', version,
      productionBom: [{ id: '2', itemId: '5', materialId: '4', materialCode: 'M1', unitName: '米',
        accessoryFlag: false, quantity: '1', lossRate: version === 2 ? '0' : '4' }],
    } }));
    api.adjust.mockImplementation(async () => { version++; return { data: 1 }; });
    const { root, button, selectDemand } = await mount();
    expect(button('调整单耗与损耗')?.disabled).toBe(true);
    await selectDemand();
    await click(root, '调整单耗与损耗');
    expect(button('直接采购')?.disabled).toBe(true);
    const input = all(root).find(row => row.type === 'input-number' && row.props.value === '0')!;
    input.props['onUpdate:value']('4');
    await settle();
    const before = api.page.mock.calls.length;
    await click(root, '保存并刷新');
    expect(api.adjust).toHaveBeenCalledWith({ id, version: 2, rows: [{ id: '2', lossRate: '4' }] });
    expect(api.page.mock.calls).toHaveLength(before + 1);
    expect(content(root)).toContain('毛需求 26 → 26 米');
    expect(button('直接采购')?.disabled).toBe(true);
    await click(root, '关闭');
    expect(api.page.mock.calls.length).toBeGreaterThan(before + 1);
  });
  it('查看明细时更新版本，同步限制申购、直采和抵扣，审核一次后刷新放行', async () => {
    api.page
      .mockResolvedValueOnce(page(false, true, 0))
      .mockResolvedValueOnce(page(false, true, 1))
      .mockImplementation(async () => page(true, true, 2));
    const { root, find, button, selectDemand } = await mount();
    await selectDemand();
    expect(button('生成申购单')?.disabled).toBe(true);
    expect(button('直接采购')?.disabled).toBe(true);
    expect(button('库存抵扣')?.disabled).toBe(true);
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
    expect(button('库存抵扣')?.disabled).toBe(false);
  });

  it('补抵余料按选中配码提交原版本，连点不会重放，撤销自动抵扣权即隐藏', async () => {
    api.page.mockImplementation(async () => {
      const result = page(true, true, 4);
      Object.assign(result.data.list[0].lines[0], { sourceOrderVersion: 4, approved: true });
      return result;
    });
    const { root, find, button, selectDemand } = await mount();
    expect(button('匹配余料')?.disabled).toBe(true);
    await selectDemand();
    await click(root, '匹配余料');
    const confirm = find('modal')!.onOk;
    await Promise.all([confirm(), confirm()]);
    await settle();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith('/admin/order/material-plan/reservations', {
      id, version: 4, rows: [{ sourceBomId: '2', sourceLineId: '1' }],
    });
    expect(api.put).not.toHaveBeenCalled();
    denied.add('order:materialplan:autoHold');
    denied.add('order:materialplan:autoTransit');
    await settle();
    expect(button('匹配余料')).toBeUndefined();
  });

  it('逐行确认、审核和撤审只提交所选行，每步使用刷新后的版本', async () => {
    let version = 3;
    api.page.mockImplementation(async () => {
      const result = page(false, true, version);
      const order = result.data.list[0];
      Object.assign(order, { partialApproved: version === 5, confirmationRequired: true });
      Object.assign(order.lines[0], { sourceOrderVersion: version, approved: version === 5, confirmed: version >= 4 });
      return result;
    });
    api.put.mockImplementation(async () => { version++; return { data: id }; });
    const { root, find, button, selectDemand } = await mount();
    for (const [label, action] of [['确认备料', 'confirm'], ['审核选中行', 'approve'], ['撤审选中行', 'unapprove'], ['取消确认备料', 'unconfirm']]) {
      await selectDemand();
      const current = version;
      expect(button('直接采购')?.disabled).toBe(version !== 5);
      if (version === 3) expect(button('审核选中行')?.disabled).toBe(true);
      if (version === 5) expect(content(root)).toContain('计划部分审核');
      expect(button(label)?.disabled).toBe(false);
      await click(root, label);
      expect(content(root)).toContain('选中的 1 条需求');
      await find('modal')!.onOk();
      await settle();
      expect(api.put).toHaveBeenLastCalledWith('/admin/order/material-plan/' + action, {
        id, version: current, rows: [{ sourceBomId: '2', sourceLineId: '1' }],
      });
    }
  });

  it('无确认状态查看权限时隐藏确认操作和字段', async () => {
    denied.add('materialPlanLine.confirmed');
    api.page.mockImplementation(async () => {
      const result = page();
      Object.assign(result.data.list[0], { confirmationRequired: true });
      Object.assign(result.data.list[0].lines[0], { sourceOrderVersion: 0, approved: false, confirmed: true });
      return result;
    });
    const { button, selectDemand, root } = await mount();
    await selectDemand();
    expect(button('确认备料')).toBeUndefined();
    expect(button('取消确认备料')).toBeUndefined();
    expect(button('审核选中行')?.disabled).toBe(true);
    const table = all(root).find((el) => el.type === 'table' && el.props['row-selection'])!.props;
    expect(table.columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'confirmed' }));
  });

  it('备料筛选在同一订单的全部明细中生效，勾选后才允许确认', async () => {
    api.page.mockImplementation(async () => {
      const result = page();
      const order = result.data.list[0];
      Object.assign(order, { confirmationRequired: true });
      Object.assign(order.lines[0], { sourceOrderVersion: 0, approved: false, confirmed: false });
      order.lines.push(Object.assign({}, order.lines[0], { sourceLineIds: ['2'], confirmed: true }));
      return result;
    });
    const { root, button } = await mount();
    const radio = all(root).find((el) => el.type === 'radio-group' && content(el).includes('全部备料'))!.props;
    const table = () => all(root).find((el) => el.type === 'table' && el.props['row-selection'])!.props;
    expect(button('确认备料')?.disabled).toBe(true);
    expect(table()['data-source']).toHaveLength(2);
    radio['onUpdate:value'](false);
    await settle();
    expect(table()['data-source'].map((row: { sourceLineIds: string[] }) => row.sourceLineIds)).toEqual([['1']]);
    radio['onUpdate:value'](true);
    await settle();
    expect(table()['data-source'].map((row: { sourceLineIds: string[] }) => row.sourceLineIds)).toEqual([['2']]);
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
