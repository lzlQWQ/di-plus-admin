import { describe, expect, it, vi, afterEach } from 'vitest';
import { h, defineComponent, reactive } from 'vue';
import { all, click, content, container, node, renderer, settle } from '/@/test-utils/renderer';
import List from '/@/views/business/srm/relation/list.vue';

const api = vi.hoisted(() => ({
  scans: vi.fn(),
  retryScan: vi.fn(),
  archive: vi.fn(),
  queryPage: vi.fn(),
  changes: vi.fn(),
  change: vi.fn(),
  queryDetail: vi.fn(),
  update: vi.fn(),
  apply: vi.fn(),
  impact: vi.fn(),
  accept: vi.fn(),
  decide: vi.fn(),
  withdraw: vi.fn(),
}));
const denied = reactive(new Set<string>());
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: () => true,
  isStaleSessionError: () => false,
  readSaveFailure: () => ({}),
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    id: '17',
    permissionsReady: true,
    loginStamp: 'a',
    permissionVersion: 1,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (source: string, field: string) => !denied.has(source + '.' + field),
    canEditField: (source: string, field: string) => !denied.has(source + '.' + field),
  }),
}));
vi.mock('/@/api/business/srm/relation/relation-api', () => ({ relationApi: api }));
vi.mock('/@/api/business/srm/incident/incident-api', () => ({ incidentApi: api }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() }, theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('archive-select') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      expose({ detail: (_id: string, open: () => unknown) => open() });
      return () => null;
    },
  }),
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    props: ['dataSource'],
    setup: (props, { attrs, slots }) => () => h('table', attrs, props.dataSource?.length ? [] : slots.emptyText?.()),
  }),
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/enum-tag/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/file-preview/index.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/srm/directory/components/category-select.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    load: vi.fn(), patch: { value: {} }, writable: { value: true }, dirty: { value: true }, ready: { value: true }, problem: { value: '' },
    validate: () => true, attach: (row: object) => ({ ...row, extensions: { note: ['核对'] } }),
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ requestClose: async () => true });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.()] : []);
    },
  }),
}));
let dispose: (() => void) | undefined;

const active = { id: '51', archiveId: '3', categoryId: '41', primaryFlag: true, enabled: true, categoryPath: '面料 / 网纱', version: 0 };
const task = {
  id: '53',
  action: 'TRANSFER',
  canDecide: true,
  status: 'PENDING',
  version: 1,
  categoryPath: '面料 / 织带',
  archiveName: '示例供方',
  targetOwnerName: '测试人员',
};
async function mount(props: Record<string, unknown>) {
  api.archive.mockResolvedValue({ data: [active, { ...active, enabled: false, categoryPath: '已解除旧分类' }] });
  api.queryPage.mockResolvedValue({ data: { list: [active], total: 1 } });
  api.changes.mockResolvedValue({ data: { list: [task], total: 1 } });
  api.change.mockResolvedValue({ data: task });
  const root = node('root');
  const app = renderer.createApp(List, props);
  for (const name of [
    'typography-text',
    'button',
    'alert',
    'tabs',
    'tab-pane',
    'card',
    'tag',
    'space',
    'form',
    'form-item',
    'input',
    'textarea',
    'radio-group',
    'radio',
    'spin',
    'result',
    'row',
    'pagination',
    'descriptions',
    'descriptions-item',
    'checkbox',
    'popconfirm',
  ])
    app.component('a-' + name, container(name));
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  return root;
}
afterEach(() => {
  dispose?.();
  denied.clear();
});
describe('嵌入供货组合', () => {
  it('组合变更按唯一档案搜索，供应商与加工厂互换，不带候选值或档案类型到接口', async () => {
    const root = await mount({});
    const find = (tag: string) => all(root).find((node) => node.type === tag)!;
    const picker = (kind: string) => all(root).find((node) => node.type === 'archive-select' && node.props.kind === kind);
    const submit = async () => { find('form').props.onFinish(); await settle(); };
    expect(picker('supplier')).toBeUndefined();
    await find('tabs').props.onChange('srmRelationChange');
    await settle();
    expect(api.changes.mock.lastCall?.[0].archiveId).toBeUndefined();
    const id = '9223372036854775806';
    for (const kind of ['supplier', 'factory']) {
      expect(picker(kind)?.props).toHaveProperty('archive-filter');
      expect(picker(kind)?.props).toHaveProperty('include-disabled');
    }
    picker('supplier')!.props.onPick({ id, code: 'A', name: '同名', extensions: { private: '不传' } });
    find('checkbox').props['onUpdate:checked'](true);
    Object.assign(find('form').props.model, { pageNum: 3, pageSize: 50, extensionFilter: '动态条件' });
    await submit();
    expect(picker('supplier')?.props.value).toBe(id);
    expect(api.changes.mock.lastCall?.[0]).toEqual({
      archiveId: id, mine: true, status: 'PENDING', pageNum: 1, pageSize: 50, extensionFilter: '动态条件',
    });
    picker('factory')!.props.onPick({ id: '802', name: '同名' });
    await submit();
    expect(picker('supplier')?.props.value).toBeUndefined();
    expect(picker('factory')?.props.value).toBe('802');
    find('pagination').props.onChange(2, 50);
    await settle();
    expect(api.changes.mock.lastCall?.[0]).toMatchObject({ archiveId: '802', pageNum: 2, mine: true, extensionFilter: '动态条件' });
    picker('factory')!.props.onPick(undefined);
    await submit();
    expect(api.changes.mock.lastCall?.[0].archiveId).toBeUndefined();
    picker('supplier')!.props.onPick({ id });
    await click(root, '重置');
    expect(api.changes.mock.lastCall?.[0]).toEqual({ pageNum: 1, pageSize: 50 });
    picker('supplier')!.props.onPick({ id });
    await find('tabs').props.onChange('srmRelation');
    await settle();
    expect(api.queryPage.mock.lastCall?.[0].archiveId).toBeUndefined();
    await find('tabs').props.onChange('srmRelationChange');
    await settle();
    expect(picker('supplier')?.props.value).toBeUndefined();
    expect(api.changes.mock.lastCall?.[0].archiveId).toBeUndefined();
  });
  it.each(['srmRelationChange.archiveId', 'partner:supplier:query', 'partnerSupplier.name'])('撤回 %s 丢弃筛选和迟到结果，不恢复旧键', async (key) => {
    const root = await mount({});
    const find = (tag: string) => all(root).find((node) => node.type === tag)!;
    const pickers = () => all(root).filter((node) => node.type === 'archive-select');
    await find('tabs').props.onChange('srmRelationChange');
    await settle();
    expect(pickers().length).toBe(2);
    pickers().find((item) => item.props.kind === 'supplier')!.props.onPick({ id: '891' });
    let finish!: (result: unknown) => void;
    api.changes.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    find('form').props.onFinish();
    await settle();
    expect(api.changes.mock.lastCall?.[0].archiveId).toBe('891');
    denied.add(key);
    await settle();
    expect(pickers().map((item) => item.props.kind)).toEqual(key === 'srmRelationChange.archiveId' ? [] : ['factory']);
    expect(api.changes.mock.lastCall?.[0].archiveId).toBeUndefined();
    finish({ data: { list: [], total: 83 } });
    await settle();
    expect(find('pagination').props.total).toBe(1);
    denied.delete(key);
    await settle();
    expect(pickers().every((item) => item.props.value === undefined)).toBe(true);
    find('form').props.onFinish();
    await settle();
    expect(api.changes.mock.lastCall?.[0].archiveId).toBeUndefined();
  });
  it('仅当前组合下不混入供方筛选，清除后可筛，未授权的加工厂不挂载', async () => {
    denied.add('partnerFactory.code');
    const root = await mount({});
    const pickers = () => all(root).filter((item) => item.type === 'archive-select');
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([active.id]);
    await settle();
    await click(root, '变更记录');
    expect(api.changes.mock.lastCall?.[0]).toMatchObject({ relationId: active.id });
    expect(pickers()).toHaveLength(0);
    await click(root, '重置');
    expect(pickers().map((item) => item.props.kind)).toEqual(['supplier']);
    expect(api.changes.mock.lastCall?.[0].relationId).toBeUndefined();
  });
  it('更多筛选保留布尔否值，折叠后标记数量，重置清除隐藏条件', async () => {
    const root = await mount({});
    await click(root, '更多筛选');
    const query = all(root).find((item) => item.type === 'table')!.props.query;
    query.enabled = false;
    query.primaryFlag = false;
    await click(root, '收起筛选');
    expect(content(root)).toContain('更多筛选（2）');
    await click(root, '重置');
    expect(content(root)).not.toContain('更多筛选（2）');
    expect(api.queryPage.mock.lastCall?.[0]).not.toHaveProperty('enabled');
  });
  it('核准物料的外部供方无组合时按准入权限提示关联准入，避免误导必须等来源系统初始化', async () => {
    api.queryPage.mockResolvedValueOnce({ data: { list: [], total: 0 } });
    api.archive.mockResolvedValueOnce({ data: [] });
    const root = await mount({ archiveId: '3', archiveType: 'SUPPLIER', externalManaged: true });
    expect(content(root)).toContain('关联准入');
    expect(content(root)).not.toContain('请在来源系统同步');
    denied.add('srm:profile:admit');
    await settle();
    expect(content(root)).not.toContain('关联准入');
    expect(content(root)).toContain('没有符合条件的供货组合');
  });
  it('有权用户可在外部供方的有效组合中发起变更，撤权后不显示变更入口', async () => {
    api.queryDetail.mockResolvedValue({ data: { ...active, cooperationState: 'FORMAL', ownerId: '17' } });
    const root = await mount({ archiveId: '3', archiveType: 'SUPPLIER', externalManaged: true });
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([active.id]);
    await settle();
    await click(root, '详情');
    const panel = all(root).find((item) => item.type === 'panel')!;
    expect(content(panel)).toContain('追加分类');
    denied.add('srm:relation:add');
    await settle();
    expect(content(root)).not.toContain('追加分类');
  });
  it('不具备供货资格的档案保留组合详情和历史查询，列表及详情均不允许变更组合', async () => {
    api.queryDetail.mockResolvedValue({ data: { ...active, cooperationState: 'FORMAL', ownerId: '17' } });
    const root = await mount({ archiveId: '3', archiveType: 'SUPPLIER', externalManaged: true, supplyBlocked: true });
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([active.id]);
    await settle();
    expect(content(root)).toContain('变更记录');
    await click(root, '详情');
    await settle();
    expect(content(all(root).find((item) => item.type === 'panel')!)).toContain('面料 / 网纱');
    expect(content(root)).not.toMatch(/追加分类|变更合作状态|移交维护人/);
  });
  it.each(['RETURNED', 'REJECTED'] as const)('供方失去供货资格后在审交接可按原节点 %s，不能批准接手', async (decision) => {
    const root = await mount({ archiveId: active.archiveId, archiveType: 'SUPPLIER', externalManaged: true, supplyBlocked: true });
    await all(root).find((item) => item.type === 'tabs')!.props.onChange('srmRelationChange');
    await settle();
    expect(all(root).some((item) => item.type === 'archive-select')).toBe(false);
    expect(api.changes).toHaveBeenLastCalledWith(expect.objectContaining({ archiveId: active.archiveId }));
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([task.id]);
    await settle();
    await click(root, '详情与处理');
    const decisionField = all(root).find((item) => item.type === 'radio-group')!.props['onUpdate:value'];
    const approval = all(root).find((item) => item.type === 'radio' && item.props.value === 'APPROVED');
    expect(approval?.props.disabled).toBe(true);
    expect(all(root).find((item) => item.type === 'alert')?.props.message).toContain('可退回或驳回');
    all(root).find((item) => item.type === 'textarea')!.props['onUpdate:value']('请核实分类');
    decisionField('APPROVED');
    await click(root, '提交处理结果');
    expect(api.accept).not.toHaveBeenCalled();
    decisionField(decision);
    await click(root, '提交处理结果');
    expect(api.accept).toHaveBeenCalledExactlyOnceWith({ id: task.id, version: task.version, decision, opinion: '请核实分类' }, expect.anything());
  });
  it('停用后允许原发起人撤回在审申请，撤权后旧确认框不再提交', async () => {
    const root = await mount({ archiveId: active.archiveId, archiveType: 'SUPPLIER', supplyBlocked: true });
    api.change.mockResolvedValueOnce({ data: { ...task, canDecide: false, canWithdraw: true } });
    await all(root).find((item) => item.type === 'tabs')!.props.onChange('srmRelationChange');
    await settle();
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([task.id]);
    await settle();
    await click(root, '详情与处理');
    expect(content(root)).not.toContain('提交处理结果');
    const confirm = all(root).find((item) => item.type === 'popconfirm')!.props.onConfirm;
    denied.add('srm:relation:withdraw');
    await settle();
    expect(content(root)).not.toContain('撤回申请');
    await confirm();
    expect(api.withdraw).not.toHaveBeenCalled();
    denied.clear();
    await settle();
    await all(root).find((item) => item.type === 'popconfirm')!.props.onConfirm();
    expect(api.withdraw).toHaveBeenCalledExactlyOnceWith({ id: task.id, version: task.version }, expect.anything());
  });
  it('详情可以对当前组合发起状态变更，操作权限失效时同步隐藏入口', async () => {
    api.queryDetail.mockResolvedValue({ data: { ...active, cooperationState: 'FORMAL', ownerId: '17' } });
    api.impact.mockResolvedValue({ data: {} });
    const root = await mount({});
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([active.id]);
    await settle();
    await click(root, '详情');
    await settle();
    const detail = all(root).find((item) => item.type === 'panel')!;
    expect(content(detail)).toContain('变更合作状态');
    denied.add('srm:relation:state');
    await settle();
    expect(content(detail)).not.toContain('变更合作状态');
    denied.clear();
    await settle();
    await click(detail, '变更合作状态');
    await settle();
    expect(api.impact).toHaveBeenCalledWith(active.id);
    expect(content(all(root).find((item) => item.type === 'panel')!)).toContain('提交申请');
  });
  it('组合保存后原窗回读最新版本，再次保存不复用原版本；回读出错锁定旧按钮', async () => {
    api.queryDetail.mockResolvedValueOnce({ data: active })
      .mockResolvedValueOnce({ data: { ...active, version: 7, categoryPath: '新组合' } })
      .mockResolvedValueOnce({ data: { ...active, id: '99' } });
    const root = await mount({});
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([active.id]);
    await settle();
    await click(root, '详情');
    const panel = all(root).find((el) => el.type === 'panel')!;
    const save = all(panel).find((el) => el.type === 'button' && content(el) === '保存')!.props.onClick;
    await save();
    await settle();
    expect(content(panel)).toContain('新组合');
    await save();
    await settle();
    expect(all(panel).find((el) => el.type === 'alert')?.props.message).toContain('已保存');
    expect(content(panel)).not.toContain('新组合');
    await save();
    expect(api.update.mock.calls.map(([data]) => [data.id, data.version])).toEqual([['51', 0], ['51', 7]]);
  });
  it('勾选待我处理时清理冲突状态和表头筛选，保留申请原因筛选', async () => {
    const root = await mount({});
    await all(root).find((item) => item.type === 'tabs')!.props.onChange('srmRelationChange');
    await settle();
    const query = all(root).find((item) => item.type === 'table')!.props.query;
    query.status = 'APPROVED';
    query.headerFilters = [{ field: 'status' }, { field: 'reason' }];
    const toggle = all(root).find((item) => item.type === 'checkbox')!.props['onUpdate:checked'];
    toggle(true);
    expect(query).toMatchObject({ mine: true, status: 'PENDING', headerFilters: [{ field: 'reason' }] });
    toggle(false);
    expect(query.status).toBeUndefined();
    expect(query.mine).toBe(false);
  });
  it('异常中心保留失败范围，单条补扫成功后只刷新该范围', async () => {
    api.scans.mockResolvedValue({ data: { list: [active], total: 1 } });
    api.retryScan.mockResolvedValue({ data: { processed: 1, failed: 0, sent: 1 } });
    const root = await mount({ scanFailed: true });
    await click(root, '重置');
    expect(api.scans).toHaveBeenCalledTimes(2);
    expect(api.queryPage).not.toHaveBeenCalled();
    expect(content(root)).not.toContain('追加分类');
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([active.id]);
    await settle();
    const retry = all(root).find((item) => item.type === 'popconfirm')!.props.onConfirm;
    await Promise.all([retry(), retry()]);
    expect(api.retryScan).toHaveBeenCalledExactlyOnceWith(active);
    expect(api.scans).toHaveBeenCalledTimes(3);
    denied.add('srm:incident:retry');
    await settle();
    expect(content(root)).not.toContain('补扫所选组合');
  });
  it('异常中心打开组合详情时仍只读，不新增发起入口', async () => {
    api.scans.mockResolvedValue({ data: { list: [active], total: 1 } });
    api.queryDetail.mockResolvedValue({ data: { ...active, cooperationState: 'FORMAL', ownerId: '17' } });
    const root = await mount({ scanFailed: true });
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([active.id]);
    await settle();
    await click(root, '详情');
    await settle();
    const detail = all(root).find((item) => item.type === 'panel')!;
    expect(content(detail)).toContain('面料 / 网纱');
    expect(content(detail)).not.toContain('变更合作状态');
    expect(content(detail)).not.toContain('移交维护人');
  });
  it('档案重置保留归属，摘要只计当前关联，无权不显示主次和计数', async () => {
    const root = await mount({ archiveId: '3', archiveType: 'SUPPLIER' });
    expect(content(root)).toContain('主要分类（1）');
    expect(content(root)).not.toContain('已解除旧分类');
    await click(root, '重置');
    expect(api.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ archiveId: '3', pageNum: 1 }));
    denied.add('srmRelation.primaryFlag');
    await settle();
    expect(content(root)).not.toContain('主要分类（1）');
  });
  it('待接手保持任务过滤，核对审批类型，撤权后不能沿用旧提交按钮', async () => {
    const root = await mount({ mine: true, transfers: true });
    expect(all(root).some((item) => item.type === 'archive-select')).toBe(false);
    await click(root, '重置');
    expect(api.queryPage).not.toHaveBeenCalled();
    expect(api.changes).toHaveBeenLastCalledWith(expect.objectContaining({ mine: true, action: 'TRANSFER' }));
    const table = all(root).find((item) => item.type === 'table')!;
    table.props.rowSelection.onChange([task.id]);
    await settle();
    await click(root, '详情与处理');
    await settle();
    expect(content(root)).toContain('同意接手');
    expect(all(root).find((item) => item.type === 'alert')?.props.message).toContain('接手未完成的评估任务');
    const button = all(root).find((item) => item.type === 'button' && content(item).trim() === '提交处理结果')!;
    const decision = all(root).find((item) => item.type === 'radio-group')!;
    decision.props['onUpdate:value']('APPROVED');
    const comment = all(root).find((item) => item.type === 'textarea')!;
    comment.props['onUpdate:value']('接受交接');
    denied.add('srm:relation:accept');
    await settle();
    expect(content(root)).not.toContain('同意接手');
    expect(all(root).find((item) => item.type === 'alert')).toBeUndefined();
    await button.props.onClick();
    expect(api.accept).not.toHaveBeenCalled();
    denied.clear();
    await settle();
    const before = api.changes.mock.calls.length;
    await click(root, '提交处理结果');
    expect(api.accept).toHaveBeenCalledExactlyOnceWith({ id: '53', version: 1, decision: 'APPROVED', opinion: '接受交接' }, expect.anything());
    expect(api.decide).not.toHaveBeenCalled();
    expect(content(root)).not.toContain('同意接手');
    expect(api.changes.mock.calls.length).toBe(before + 1);
    expect(api.changes).toHaveBeenLastCalledWith(expect.objectContaining({ mine: true, action: 'TRANSFER' }));
  });
  it('本人演练的接手节点明确显示真实影响，服务端未授权时不显示提交按钮', async () => {
    const root = await mount({ mine: true, transfers: true });
    api.change.mockResolvedValueOnce({ data: { ...task, adminTrial: true } });
    all(root).find((item) => item.type === 'table')!.props.rowSelection.onChange([task.id]);
    await settle();
    await click(root, '详情与处理');
    await settle();
    expect(content(root)).toContain('确认移交');
    expect(content(root)).not.toContain('同意接手');
    expect(all(root).find((item) => item.type === 'alert')?.props.message).toContain('实际转给所选接手人');
    denied.add('srm:relation:accept');
    await settle();
    expect(content(root)).not.toContain('提交处理结果');
  });
});
