import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import PlanForm from '../form.vue';
import { access, changes, bundleSummary, batchDraft, reviewBatch } from '/@/constants/business/cutting/plan/plan-const';

it('勾选后按表头筛选会先恢复全部配码，不能在有隐藏行时批量保存', () => {
  const selected = ['A', 'B'];
  let visible = ['A'];
  const table = {
    hasQuery: true,
    reset() {
      this.hasQuery = false;
      visible = [...selected];
    },
  };
  expect(reviewBatch()).toBe(false);
  expect(reviewBatch(table)).toBe(false);
  expect(visible).toEqual(selected);
  expect(reviewBatch(table)).toBe(true);
});

it('批量转入只复制来源主键、版本、日期与可裁上限，逐行修改计划数不改变原余量', () => {
  const source = {
    mpsLineId: '9007199254740993',
    scheduleId: '9007199254740994',
    sourceVersion: 5,
    cutDate: '2026-12-29',
    quantity: 12,
    mpsNumber: 'CT001',
    itemCode: 'A',
  };
  const row = batchDraft(source);
  row.quantity = 8;
  expect(row).toEqual({
    mpsLineId: source.mpsLineId,
    scheduleId: source.scheduleId,
    sourceVersion: 5,
    cutDate: source.cutDate,
    quantity: 8,
    remaining: 12,
  });
  expect(source.quantity).toBe(12);
});

describe('裁剪工票', () => {
  it('区分新建字段、修改和工票专用操作', () => {
    const guard = access({
      permissionsReady: true,
      hasPermission: (key: string) => key !== 'cutting:plan:unapprove',
      canViewField: () => true,
      canEditField: (resource: string, key: string) => resource === 'cuttingPlanCreate' || key === 'marker',
    });
    expect(guard.write('actualQty', true)).toBe(true);
    expect(guard.write('actualQty', false)).toBe(false);
    expect(guard.act('split')).toBe(false);
    expect(guard.act('unapprove')).toBe(false);
    expect(guard.act('scan')).toBe(true);
  });
  it('忽略未修改和无权字段，保留有权清空', () => {
    expect(
      changes({ marker: 'A', actualQty: 10, remark: '' }, { marker: 'A', actualQty: 5, remark: '原备注' }, (key) => key !== 'actualQty')
    ).toEqual({ remark: '' });
  });
  it('按实裁预测扎数和尾扎，计划量不能代替实裁', () => {
    const row = { quantity: 20, layers: 6, ratio: 4, bundleSize: 10 };
    expect(bundleSummary(row)).toBe('');
    expect(bundleSummary({ ...row, actualQty: 24 })).toBe('共 3 扎，末扎 4 件');
    expect(bundleSummary({ ...row, actualQty: 23 })).toContain('不一致');
  });
});

const api = vi.hoisted(() => ({
  sources: vi.fn(), detail: vi.fn(), labels: vi.fn(), create: vi.fn(), createBatch: vi.fn(), update: vi.fn(), act: vi.fn(), warn: vi.fn(), report: vi.fn(),
}));
vi.mock('/@/api/business/cutting/plan/plan-api', () => ({ cuttingApi: api }));
vi.mock('ant-design-vue', () => ({ QRCode: container('qr'), message: { warning: api.warn, success: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.report } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true, canViewField: () => true, canEditField: () => true }),
}));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/reference-table', () => ({ useReferenceAnchors: () => ({ visible: () => false, changed: vi.fn() }) }));
vi.mock('/@/components/business/mps/reference-columns', () => ({ useProductionReferences: () => ref([]) }));
vi.mock('/@/components/business/design/inline', () => ({ useInlineFields: () => ({
  ready: ref(true), problem: ref(''), dirty: ref(false), load: vi.fn(), validate: () => true,
  design: { actionConfig: vi.fn(), shown: () => true, schema: ref(undefined) }, attach: (body: unknown) => body,
}) }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('employee') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: container('panel') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: defineComponent({
  inheritAttrs: false,
  setup: (_, { attrs, slots }) => () => h('table', attrs, [
    slots.action?.(),
    ...(attrs['data-source'] as object[]).map(record => slots.bodyCell?.({
      record, column: { key: 'pick', dataIndex: 'ticketNo' },
    })),
  ]),
}) }));

describe('裁剪来源、工票切换与回填', () => {
  const first = { mpsLineId: '9007199254740995', mpsNumber: 'CT-A', cutDate: '2027-01-01', quantity: 16, sourceVersion: 1 };
  const other = { mpsLineId: '9007199254740997', mpsNumber: 'CT-B', cutDate: '2027-01-03', quantity: 9, sourceVersion: 7, scheduleId: '800' };
  let unmount: () => void;
  beforeEach(() => {
    vi.resetAllMocks();
    api.sources.mockResolvedValue({ data: [first, other] });
  });
  afterEach(() => unmount?.());
  async function mount(id?: string, batch = false) {
    const app = renderer.createApp(PlanForm);
    for (const tag of ['a-modal', 'a-space', 'a-spin', 'a-tag', 'a-tabs', 'a-tab-pane', 'a-input-search', 'a-input', 'a-textarea', 'a-button',
      'a-form', 'a-form-item', 'a-input-number', 'a-date-picker', 'a-alert', 'a-popconfirm', 'a-checkbox', 'a-select']) app.component(tag, container(tag));
    const root = node('root');
    const vm = app.mount(root) as unknown as InstanceType<typeof PlanForm>;
    unmount = () => app.unmount();
    await vm.showModal(id, batch);
    await settle();
    expect(api.report).not.toHaveBeenCalled();
    const panel = () => all(root).find(el => el.type === 'panel')!.props;
    const input = (name: string) => all(root).find(el => el.props.placeholder === name)!.props;
    const choose = async (index: number) => {
      await all(root).filter(el => el.props.class === 'pick')[index].props.onClick();
      await settle();
    };
    return { root, panel, input, choose };
  }
  it('更换配码清除原岗，已卸载的迟到选择不得带入新计划', async () => {
    const { panel, root, choose } = await mount();
    await choose(0);
    const picker = () => all(root).find((el) => el.type === 'employee' && el.props.placeholder === '选择裁剪责任人')!.props;
    const old = picker()['onUpdate:value'];
    old(['9007199254740999']);
    await settle();
    expect(panel().draft.cutEmployeeIds).toEqual(['9007199254740999']);
    await choose(1);
    old(['41']);
    await settle();
    expect(panel().draft.cutEmployeeIds).toBeUndefined();
    picker()['onUpdate:value'](['52', '53']);
    await settle();
    api.create.mockResolvedValue({ data: '23' });
    api.detail.mockResolvedValue({ data: { id: '23', version: 0, status: 'DRAFT', cutEmployeeIds: ['52', '53'], cutEmployeeNames: ['甲', '乙'] } });
    await panel()['save-changes']();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ cutEmployeeIds: ['52', '53'], mpsLineId: other.mpsLineId }), undefined);
    expect(api.detail).toHaveBeenCalledWith('23');
  });

  it('批量按已勾选的配码独立选人，逐张回读，不把上一张选择复制到下一张', async () => {
    const { panel, root } = await mount(undefined, true);
    const select = all(root).filter((el) => el.type === 'a-checkbox' && el.props['aria-label'] === '选择配码行');
    select[0].props.onChange();
    select[1].props.onChange();
    await settle();
    const picker = () => all(root).find((el) => el.type === 'employee' && el.props.placeholder === '选择拉布责任人')!.props;
    picker()['onUpdate:value'](['11']);
    await settle();
    const target = all(root).find((el) => el.type === 'a-select' && el.props.id === 'cutting-crew-target')!.props;
    target['onUpdate:value'](target.options[1].value);
    await settle();
    expect(picker().value).toBeUndefined();
    picker()['onUpdate:value'](['12', '13']);
    await settle();
    api.createBatch.mockResolvedValue({ data: ['20', '21'] });
    api.detail.mockResolvedValueOnce({ data: { id: '20', status: 'DRAFT', version: 0, spreadEmployeeIds: ['11'], spreadEmployeeNames: ['甲'] } })
      .mockResolvedValueOnce({ data: { id: '21', status: 'DRAFT', version: 0, spreadEmployeeIds: ['12', '13'], spreadEmployeeNames: ['乙', '丙'] } });
    await panel()['save-changes']();
    expect(api.createBatch).toHaveBeenCalledWith([
      expect.objectContaining({ mpsLineId: first.mpsLineId, spreadEmployeeIds: ['11'] }),
      expect.objectContaining({ mpsLineId: other.mpsLineId, spreadEmployeeIds: ['12', '13'] }),
    ], undefined);
    expect(api.detail.mock.calls).toEqual([['20'], ['21']]);
    expect(api.report).not.toHaveBeenCalled();
  });

  it('仅改责任人也必须提交原版本，回读缺失时阻止二次提交', async () => {
    api.detail.mockResolvedValueOnce({ data: { id: '81', version: 2, status: 'DRAFT', cutEmployeeIds: ['11'], cutEmployeeNames: ['甲'] } })
      .mockResolvedValueOnce({ data: { id: '81', version: 3, status: 'DRAFT' } });
    api.update.mockResolvedValue({ data: '81' });
    const { root, panel } = await mount('81');
    const picker = all(root).find((el) => el.type === 'employee' && el.props.placeholder === '选择裁剪责任人')!.props;
    picker['onUpdate:value']([]);
    await settle();
    expect(panel().dirty).toBe(true);
    const save = panel()['save-changes'];
    await save();
    await settle();
    expect(api.update).toHaveBeenCalledWith({ id: '81', version: 2, cutEmployeeIds: [] }, undefined);
    expect(all(root).some((el) => el.type === 'a-alert' && el.props.message?.includes('勿重复提交'))).toBe(true);
    await save();
    expect(api.update).toHaveBeenCalledTimes(1);
  });

  it('许可撤回后重查没有可用来源，清除旧件数、日期和选择，不提交旧来源', async () => {
    const { root, panel, choose, input } = await mount();
    await choose(0);
    const pick = all(root).find(el => el.props.class === 'pick')!.props.onClick;
    api.sources.mockResolvedValueOnce({ data: [] });
    await input('制单号').onSearch();
    await settle();
    const table = all(root).find(el => el.type === 'table' && el.props['empty-hint']);
    expect(table?.props['empty-hint']).toContain('公司启用开裁许可时');
    expect(table?.props['data-source']).toEqual([]);
    pick();
    expect(panel().draft.quantity).toBeUndefined();
    expect(panel().draft.cutDate).toBeUndefined();
    await panel()['save-changes']();
    expect(api.create).not.toHaveBeenCalled();
  });
  it.each([false, true])('重新查询即撤回上次自动带入的件数和日期，查询失败 %s', async failed => {
    const { panel, choose, input } = await mount();
    await choose(0);
    expect(panel().draft).toMatchObject({ cutDate: first.cutDate, quantity: first.quantity });
    if (failed) api.sources.mockRejectedValueOnce(new Error('不可读'));
    await input('制单号').onSearch();
    await settle();
    expect(panel().draft.quantity).toBeUndefined();
    expect(panel().draft.cutDate).toBeUndefined();
    expect(panel().dirty).toBe(false);
    expect(api.create).not.toHaveBeenCalled();
  });
  it('更换配码时保留独立填入的件数、日期、备注，按新余量复核', async () => {
    const { panel, choose } = await mount();
    await choose(0);
    Object.assign(panel().draft, { quantity: 13, cutDate: '2027-01-10', remark: '手填' });
    await choose(1);
    expect(panel().draft).toMatchObject({ quantity: 13, cutDate: '2027-01-10', remark: '手填' });
    await panel()['save-changes']();
    expect(api.warn).toHaveBeenCalledWith(expect.stringContaining('超过可裁余量'));
    expect(api.create).not.toHaveBeenCalled();
  });
  it('换配码时只更新自动值，新建提交当前排产的版次与余量', async () => {
    const { panel, choose } = await mount();
    await choose(0);
    await choose(1);
    expect(panel().draft).toMatchObject({ quantity: 9, cutDate: other.cutDate });
    api.create.mockResolvedValue({ data: '20' });
    api.detail.mockResolvedValue({ data: { id: '20', status: 'DRAFT', version: 0, quantity: 9, cutDate: other.cutDate } });
    await panel()['save-changes']();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
      mpsLineId: other.mpsLineId, scheduleId: '800', sourceVersion: 7, remaining: 9, quantity: 9,
    }), undefined);
  });
  it('工票页可核对全部有效票、勾选补打和筛选顺序，异常及作废票不可勾选', async () => {
    const tickets = [
      { id: '1', ticketNo: 'A', ticketStatus: 'READY', ticketQty: 1 },
      { id: '2', ticketNo: 'B', ticketStatus: 'SCANNED', ticketQty: 2 },
      { id: '3', ticketNo: 'C', ticketStatus: 'EXCEPTION', ticketQty: 3 },
      { id: '4', ticketNo: 'D', ticketStatus: 'VOID', ticketQty: 4 },
    ];
    const plan = { id: '20', status: 'APPROVED', version: 1, mpsNumber: 'M20', tickets };
    api.detail.mockResolvedValue({ data: plan });
    api.labels.mockResolvedValue({ data: { ...plan, tickets: [tickets[1], tickets[0]] } });
    const { root } = await mount('20');
    const table = () => all(root).find((el) => el.type === 'table' && el.props['row-selection'])!.props;
    const selection = () => table()['row-selection'];
    all(root).find((el) => el.type === 'a-tabs')!.props['onUpdate:activeKey']('cards');
    table().onLocalRows([...tickets].reverse());
    await settle();
    expect(tickets.map((row) => selection().getCheckboxProps(row).disabled)).toEqual([false, false, true, true]);
    expect(content(root)).toContain('打印全部有效工票（2）');
    selection().onChange(['1', '2', '3', '4']);
    await settle();
    expect(selection().selectedRowKeys).toEqual(['2', '1']);
    await click(root, '打印勾选工票（2）');
    expect(api.labels).toHaveBeenCalledWith('20', 1, ['2', '1']);
    expect(content(root)).toContain('已排除 2 张');
    table().onLocalRows([tickets[0], tickets[2]]);
    await settle();
    expect(selection().selectedRowKeys).toEqual(['1']);
    expect(content(root)).not.toContain('已排除 2 张');
    expect(content(root)).toContain('打印勾选工票（1）');
    expect(api.act).not.toHaveBeenCalled();
  });
  it.each([false, true])('切换工票应清掉前一张的拆扎件数和异常原因，扫码输入 %s', async scanner => {
    api.detail.mockResolvedValue({ data: { id: '20', status: 'APPROVED', version: 1, tickets: [
      { id: '1', ticketNo: 'A', ticketStatus: 'READY' }, { id: '2', ticketNo: 'B', ticketStatus: 'READY' },
    ] } });
    const { root, input } = await mount('20');
    await click(root, 'A');
    input('拆出件数')['onUpdate:value'](3);
    input('异常原因')['onUpdate:value']('仅 A');
    await settle();
    if (scanner) input('扫码或选择工票')['onUpdate:value']('B');
    else await click(root, 'B');
    await settle();
    expect(input('扫码或选择工票').value).toBe('B');
    expect(input('拆出件数').value).toBeUndefined();
    expect(input('异常原因').value).toBe('');
    expect(api.act).not.toHaveBeenCalled();
  });
  it('手填值即便与旧配码相同也不随更换来源重置', async () => {
    const { panel, choose } = await mount();
    Object.assign(panel().draft, { quantity: first.quantity, cutDate: first.cutDate });
    await choose(0);
    await choose(1);
    expect(panel().draft).toMatchObject({ quantity: first.quantity, cutDate: first.cutDate });
  });
  it('只手改其中一项时另一项仍由下一来源带入', async () => {
    const { panel, choose } = await mount();
    await choose(0);
    panel().draft.quantity = 4;
    await choose(1);
    expect(panel().draft).toMatchObject({ quantity: 4, cutDate: other.cutDate });
  });
  it('新的来源列表不接受先前按钮迟到的点选', async () => {
    const { panel, input, root } = await mount();
    const old = all(root).find(el => el.props.class === 'pick')!.props.onClick;
    api.sources.mockResolvedValueOnce({ data: [other] });
    await input('制单号').onSearch();
    await settle();
    old();
    expect(panel().draft.quantity).toBeUndefined();
  });
  it('撤审依当前版本执行，成功后回读草稿和新版本，清除工票操作', async () => {
    api.detail.mockResolvedValueOnce({ data: { id: '20', version: 3, status: 'APPROVED' } })
      .mockResolvedValueOnce({ data: { id: '20', version: 4, status: 'DRAFT', cutDate: first.cutDate, quantity: first.quantity } });
    const { root, panel, input } = await mount('20');
    input('扫码或选择工票')['onUpdate:value']('A');
    await settle();
    await all(root).find(el => el.props.title === '确认撤审？')!.props.onConfirm();
    await settle();
    expect(api.act).toHaveBeenCalledWith('unapprove', { id: '20', version: 3 });
    expect(api.detail).toHaveBeenCalledTimes(2);
    expect(panel().draft.quantity).toBe(first.quantity);
    expect(all(root).some(el => el.props.placeholder === '扫码或选择工票')).toBe(false);
    expect(all(root).some(el => el.props.title === '确认审核并扎包？')).toBe(true);
  });
  it('撤审遇下游占用不假定草稿，保留原工票供经办人核对', async () => {
    api.detail.mockResolvedValue({ data: { id: '20', version: 3, status: 'APPROVED' } });
    api.act.mockRejectedValue({ data: { code: 30001 } });
    const { root, input } = await mount('20');
    input('扫码或选择工票')['onUpdate:value']('A');
    await settle();
    await all(root).find(el => el.props.title === '确认撤审？')!.props.onConfirm();
    await settle();
    expect(input('扫码或选择工票').value).toBe('A');
    expect(api.act).toHaveBeenCalledOnce();
    expect(api.detail).toHaveBeenCalledOnce();
    expect(all(root).some(el => el.props.title === '确认审核并扎包？')).toBe(false);
  });
});
