import { afterEach, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '/@/views/business/personnel/capacity/list.vue';

const api = vi.hoisted(() => ({
  queryPage: vi.fn(),
  queryDetail: vi.fn(),
  load: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  previewStandards: vi.fn(),
  applyStandards: vi.fn(),
  previewTeam: vi.fn(),
  refreshTeam: vi.fn(),
  restoreScroll: vi.fn(),
}));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/personnel/capacity/capacity-api', () => ({ capacityApi: api }));
vi.mock('/@/api/business/supply/schedule/schedule-api', () => ({ scheduleApi: api }));
vi.mock('/@/api/business/personnel/employee/employee-api', () => ({ employeeApi: {} }));
vi.mock('/@/api/business/personnel/team/team-api', () => ({ teamApi: {} }));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({}) }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({}) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key + '.write'),
  }),
}));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: vi.fn() },
  message: { success: vi.fn(), warning: vi.fn() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null, ReloadOutlined: () => null, SearchOutlined: () => null }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true, readSaveFailure: () => ({}) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/support/dict-select/index.vue', () => ({ default: container('dict') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('select') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: container('tools') }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filter') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({ dirty: { value: false }, load: api.load, ready: { value: true }, problem: { value: '' }, validate: () => true, attach: (data: object) => data }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { slots, attrs, expose }) {
      expose({ resetChanges: vi.fn(), requestClose: () => true, captureScroll: () => api.restoreScroll });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: attrs.onClose })] : []);
    },
  }),
}));

const first = {
  id: '9007199254740993',
  version: 4,
  teamId: '20',
  workDate: '2026-12-30',
  people: 8,
  hours: '8.00',
  inheritHours: true,
  extraPeople: 2,
  extraHours: '0.75',
  personHours: '87.50',
};
const second = { ...first, id: '9007199254740994', hours: '0.00', extraHours: '0.00', personHours: '0.00', inheritHours: false };
let dispose: () => void;
afterEach(() => {
  dispose?.();
  denied.clear();
  vi.clearAllMocks();
});

async function mount() {
  api.queryPage.mockResolvedValue({ data: { list: [first, second], total: 2 } });
  api.queryDetail.mockImplementation(async (id: string) => ({ data: id === first.id ? first : second }));
  const root = node('root');
  const app = renderer.createApp(List);
  for (const name of 'result alert row col input input-number button card form-item form-item-rest space spin pagination typography-text date-picker range-picker empty tag checkbox checkbox-group tree-select timeline timeline-item descriptions descriptions-item'.split(
    ' '
  )) {
    app.component('a-' + name, container(name));
  }
  app.component(
    'a-form',
    defineComponent({
      setup(_, { slots, expose }) {
        expose({ validateFields: async () => true });
        return () => h('form', {}, slots.default?.());
      },
    })
  );
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  const table = () => all(root).find((item) => item.type === 'table')!.props;
  const panel = () => all(root).find((item) => item.type === 'panel')!;
  const values = () =>
    all(panel())
      .filter((item) => item.type === 'dd')
      .map(content);
  const open = async (row: typeof first) => {
    table().customRow(row).onDblclick({ target: {} });
    await settle();
  };
  const change = async (name: string, value: string | number | null) => {
    const field = all(panel()).find((item) => item.props.name === name)!;
    all(field)
      .find((item) => item.type === 'input-number')!
      .props['onUpdate:value'](value);
    await settle();
  };
  return { root, table, panel, values, open, change };
}

it('多日新建逐日试算，不将天数乘入人时，基础人数留空时等待班组标准', async () => {
  const { root, panel, values, change } = await mount();
  await click(root, '新建');
  const dates = all(panel()).filter((item) => item.type === 'date-picker');
  dates[0].props['onUpdate:value']('2026-12-29');
  dates[1].props['onUpdate:value']('2026-12-31');
  await change('hours', '8.50');
  expect(values()).toEqual([]);
  await change('people', 4);
  expect(content(panel())).toContain('按单日试算');
  expect(content(panel())).toContain('保存 3 天');
  expect(values()).toEqual(['34', '0', '34']);
});

it('双击日人力展示本行，切换行保留零值，撤权后同时隐藏三列和详情人时', async () => {
  const { table, panel, values, open } = await mount();
  const metrics = () => table().columns.filter((column: { title: string }) => column.title.endsWith('人时'));
  expect(metrics().map((column: { title: string }) => column.title)).toEqual(['正班人时', '加班人时', '合计人时']);
  expect(metrics().map((column: { customRender: (args: { record: typeof first }) => string }) => column.customRender({ record: first }))).toEqual([
    '80',
    '7.5',
    '87.5',
  ]);
  await open(first);
  expect(values()).toEqual(['80', '7.5', '87.5']);
  expect(panel().props.dirty).toBe(false);
  await panel().props.navigation.next();
  await settle();
  expect(values()).toEqual(['0', '0', '0']);
  denied.add('personnelCapacity.extraPeople');
  await settle();
  expect(metrics()).toEqual([]);
  expect(values()).toEqual([]);
  expect(api.update).not.toHaveBeenCalled();
});

it('改加时实时试算，超限禁存，取班组默认时隐藏旧合计，保存仅发送差异', async () => {
  const { panel, values, open, change } = await mount();
  await open(first);
  await change('extraHours', '16.01');
  expect(values()).toEqual([]);
  expect(all(panel()).find((item) => item.type === 'alert')?.props.message).toContain('24');
  expect(all(panel()).find((item) => item.type === 'button' && content(item) === '保存')?.props.disabled).toBe(true);
  await change('hours', null);
  expect(content(panel())).toContain('保存后按班组标准计算人时');
  await change('hours', '8.00');
  await change('extraHours', '1.25');
  expect(content(panel())).toContain('试算');
  expect(values()).toEqual(['80', '12.5', '92.5']);
  await click(panel(), '保存');
  expect(api.update).toHaveBeenCalledExactlyOnceWith({ id: first.id, version: first.version, extraHours: '1.25' });
});

it('只读账号显示班组快照，无输入也无保存操作', async () => {
  denied.add('personnel:capacity:update');
  const { panel, values, open } = await mount();
  await open(first);
  expect(values()).toEqual(['80', '7.5', '87.5']);
  expect(all(panel()).some((item) => item.type === 'input-number' || content(item) === '保存')).toBe(false);
});

it('连续登记按返回的首日主键重读，人时按服务端值回填，再次保存只改当天', async () => {
  const { root, panel, change } = await mount();
  api.create.mockResolvedValueOnce({ data: first.id });
  const row = { ...first, version: 9, extensions: { level: ['0'] } };
  api.queryDetail.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: { ...row, version: 12, hours: '7.00' } });
  await click(root, '新建');
  const dates = all(panel()).filter((item) => item.type === 'date-picker');
  dates[0].props['onUpdate:value']('2026-12-30');
  dates[1].props['onUpdate:value']('2026-12-31');
  all(panel()).find((item) => item.type === 'select')!.props['onUpdate:value']('20');
  await change('people', 8);
  await change('hours', '8.00');
  await click(panel(), '保存 2 天');
  await settle();
  expect(api.queryDetail).toHaveBeenCalledWith(first.id);
  expect(api.load).toHaveBeenLastCalledWith(first.id, 9, false, row, true, true);
  expect(panel().props.open).toBe(true);
  expect(panel().props.dirty).toBe(false);
  expect(all(panel()).some((item) => item.props.message?.includes('仅作用于当天'))).toBe(true);
  expect(panel().props.draft.endDate).toBeUndefined();
  await change('hours', '7.00');
  await click(panel(), '保存');
  await settle();
  expect(api.create).toHaveBeenCalledOnce();
  expect(api.update).toHaveBeenCalledExactlyOnceWith({ id: first.id, version: 9, hours: '7.00' });
  expect(panel().props.draft.version).toBe(12);
  expect(panel().props.dirty).toBe(false);
});

it('保存后回读串单时锁定旧回调，不回显其他班组', async () => {
  const { panel, open, change } = await mount();
  await open(first);
  await change('hours', '5.00');
  const submit = panel().props['save-changes'];
  api.queryDetail.mockResolvedValueOnce({ data: second });
  expect(await submit()).toBe(false);
  await settle();
  expect(panel().props.open).toBe(true);
  expect(panel().props.draft.id).toBe(first.id);
  expect(panel().props['save-changes']).toBeUndefined();
  await submit();
  expect(api.update).toHaveBeenCalledOnce();
  api.queryDetail.mockResolvedValueOnce({ data: { ...first, hours: '5.00', version: 6 } });
  await click(panel(), '重试读取');
  expect(api.queryDetail).toHaveBeenLastCalledWith(first.id);
  expect(panel().props.draft).toMatchObject({ id: first.id, hours: '5.00', version: 6 });
  expect(api.update).toHaveBeenCalledOnce();
});

it('主动固定同值应提交每人工时，恢复继承只发送明确空值', async () => {
  const { panel, open } = await mount();
  await open(first);
  await click(panel(), '固定当前值');
  expect(panel().props.dirty).toBe(true);
  await click(panel(), '保存');
  expect(api.update).toHaveBeenNthCalledWith(1, { id: first.id, version: first.version, hours: first.hours });
  await open(second);
  await click(panel(), '恢复继承');
  expect(content(panel())).toContain('保存后按班组标准计算人时');
  await click(panel(), '保存');
  expect(api.update).toHaveBeenNthCalledWith(2, { id: second.id, version: second.version, hours: null });
});

it('固定同值后留窗，按回读版本恢复班组工时，未改动不再保存', async () => {
  const { panel, open } = await mount();
  await open(first);
  const manual = { ...first, version: 8, inheritHours: false };
  const inherited = { ...first, version: 11, hours: '7.50', personHours: '82.50' };
  api.queryDetail.mockResolvedValueOnce({ data: manual }).mockResolvedValueOnce({ data: inherited });
  await click(panel(), '固定当前值');
  await click(panel(), '保存');
  expect(panel().props.open).toBe(true);
  expect(panel().props.dirty).toBe(false);
  expect(content(panel())).toContain('手工固定');
  expect(api.update).toHaveBeenCalledExactlyOnceWith({ id: first.id, version: first.version, hours: first.hours });
  await click(panel(), '恢复继承');
  await click(panel(), '保存');
  expect(api.update).toHaveBeenLastCalledWith({ id: first.id, version: 8, hours: null });
  expect(panel().props.draft).toMatchObject({ id: first.id, version: 11, inheritHours: true, hours: '7.50' });
  expect(content(panel())).toContain('继承班组');
  expect(panel().props.dirty).toBe(false);
  await panel().props['save-changes']();
  expect(api.update).toHaveBeenCalledTimes(2);
});

it('新增后保留当前记录，回读新版本和工时后再次保存走修改，回读失败不能重提', async () => {
  const { root, panel, values, change } = await mount();
  api.create.mockResolvedValue({ data: first.id });
  await click(root, '新建');
  await click(panel(), '保存');
  expect(panel().props.open).toBe(true);
  expect(panel().props.dirty).toBe(false);
  expect(values()).toEqual(['80', '7.5', '87.5']);
  await change('extraHours', '1.00');
  api.queryDetail.mockRejectedValueOnce(new Error('回读失败'));
  await click(panel(), '保存');
  expect(api.create).toHaveBeenCalledTimes(1);
  expect(api.update).toHaveBeenCalledExactlyOnceWith({ id: first.id, version: 4, extraHours: '1.00' });
  expect(panel().props.open).toBe(true);
  expect(all(panel()).find((item) => item.type === 'alert')!.props.message).toContain('已保存');
  expect(all(panel()).some((item) => item.type === 'button' && content(item) === '保存')).toBe(false);
  api.queryDetail.mockResolvedValueOnce({ data: { ...first, extraHours: '1.00', version: 5 } });
  await click(panel(), '重试读取');
  expect(api.queryDetail).toHaveBeenLastCalledWith(first.id);
  expect(panel().props.draft).toMatchObject({ id: first.id, version: 5, extraHours: '1.00' });
  expect(panel().props.dirty).toBe(false);
  expect(content(panel())).not.toContain('重试读取');
  expect(api.create).toHaveBeenCalledOnce();
  expect(api.update).toHaveBeenCalledOnce();
});

const source = { ...first, teamVersion: 3, teamHours: '7.50' };
const tomorrow = { ...source, id: '9007199254740995', workDate: '2026-12-31' };
const pinned = { ...source, id: '9007199254740996', workDate: '2026-12-29', inheritHours: false };
it('原修改和工时权限不自动开放两个批量动作，按独立授权分别显示', async () => {
  denied.add('personnel:capacity:applyStandards');
  denied.add('supply:schedule:refreshTeam');
  const { root } = await mount();
  expect(content(root)).not.toContain('预览标准工时');
  expect(content(root)).not.toContain('刷新产线工时');
  denied.delete('personnel:capacity:applyStandards');
  await settle();
  expect(content(root)).toContain('预览标准工时');
  expect(content(root)).not.toContain('刷新产线工时');
  denied.delete('supply:schedule:refreshTeam');
  denied.add('personnelCapacity.hours.write');
  await settle();
  expect(content(root)).not.toContain('预览标准工时');
  expect(content(root)).toContain('刷新产线工时');
});
async function preview(schedule = false) {
  const { root } = await mount();
  await click(root, schedule ? '刷新产线工时' : '预览标准工时');
  const popup = () => all(root).find((entry) => entry.type === 'panel' && entry.props.open && entry.props.title?.includes('工时'))!;
  const controls = (type: string) =>
    all(popup())
      .filter((entry) => entry.type === type)
      .map((entry) => entry.props);
  const change = async (type: string, value: unknown, index = 0) => {
    controls(type)[index]['onUpdate:value'](value);
    await settle();
  };
  await change('select', '20');
  await change('range-picker', ['2026-12-29', '2026-12-31']);
  if (schedule) {
    await change('select', '30', 1);
    await change('select', '40', 2);
    await change('input-number', '12');
  }
  const load = () => controls('form')[0].onFinish();
  const table = () => controls('table')[0];
  const selection = () => table()['row-selection'];
  const choose = async (...dates: string[]) => {
    selection().onChange(dates);
    await settle();
  };
  return { root, popup, controls, change, load, table, selection, choose };
}

it('预览不自动勾选，手工禁选，表头筛选清除隐藏日期，保存后停在同一班组并重读', async () => {
  api.previewStandards.mockResolvedValue({ data: [pinned, source, tomorrow] });
  api.applyStandards.mockResolvedValue({ data: 1 });
  const { popup, load, table, selection, choose } = await preview();
  await load();
  await settle();
  const rows = table()['data-source'];
  expect(rows[1]).toMatchObject({ nextTotal: '82.5', nextHours: '7.5' });
  expect(selection().getCheckboxProps(rows[0]).disabled).toBe(true);
  expect(selection().selectedRowKeys).toEqual([]);
  await choose(source.workDate, tomorrow.workDate, pinned.workDate);
  expect(selection().selectedRowKeys).toEqual([source.workDate, tomorrow.workDate]);
  table().onLocalRows([rows[1]]);
  await settle();
  expect(selection().selectedRowKeys).toEqual([source.workDate]);
  const before = all(popup()).find((item) => item.type === 'table')!;
  await click(popup(), '应用标准工时（1 天）');
  expect(all(popup()).find((item) => item.type === 'table')).toBe(before);
  expect(api.restoreScroll).toHaveBeenCalledOnce();
  expect(api.applyStandards).toHaveBeenCalledExactlyOnceWith({ teamId: '20', teamVersion: 3, days: [{ id: first.id, version: 4 }] });
  expect(api.previewStandards).toHaveBeenCalledTimes(2);
  expect(api.previewStandards).toHaveBeenLastCalledWith({ teamId: '20', startDate: '2026-12-29', endDate: '2026-12-31' });
  expect(selection().selectedRowKeys).toEqual([]);
  expect(popup().props.open).toBe(true);
  // 本用例的表格替身手动派发筛选结果，不允许重新提交被筛掉的日期。
  await choose(tomorrow.workDate);
  expect(selection().selectedRowKeys).toEqual([]);
});

it('应用成功但回读失败时移除过期预览，重试预览不重复应用', async () => {
  api.previewStandards.mockResolvedValueOnce({ data: [source] }).mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce({ data: [{ ...source, version: source.version + 1 }] });
  api.applyStandards.mockResolvedValue({ data: 1 });
  const { popup, load, controls, selection, choose } = await preview();
  await load();
  await settle();
  await choose(source.workDate);
  await click(popup(), '应用标准工时（1 天）');
  expect(controls('table')).toHaveLength(0);
  expect(controls('alert')[0].message).toContain('已保存');
  expect(api.restoreScroll).not.toHaveBeenCalled();
  await load();
  await settle();
  expect(selection().selectedRowKeys).toEqual([]);
  expect(api.previewStandards).toHaveBeenCalledTimes(3);
  expect(api.applyStandards).toHaveBeenCalledOnce();
});

it('合计工时相同而班次拆分改变时可显式刷新，旧档或已相同的快照不改写', async () => {
  const target = { bizDate: source.workDate, id: '80', version: 0, working: true, occupied: '0',
    workers: 10, shiftHours: '8.75', minutesPerPiece: '12', capacity: '437' };
  const prior = { total: '87.50', regular: '75', extra: '12.50' };
  const same = { total: '87.50', regular: '80', extra: '7.50' };
  const show = (laborHours: { total: string; regular?: string; extra?: string }) =>
    api.previewTeam.mockResolvedValueOnce({ data: [{ source, target: { ...target, laborHours }, linked: true }] });
  const { load, table } = await preview(true);
  for (const [snapshot, blocked] of [[prior, false], [same, true], [{ total: '87.50' }, true]] as const) {
    show(snapshot);
    await load();
    await settle();
    expect(table()['data-source'][0].blocked).toBe(blocked);
  }
  expect(api.refreshTeam).not.toHaveBeenCalled();
});

it('只有日人力读取权也可按已授产线权限刷新，保留独立配置和已排产日期', async () => {
  denied.add('personnel:capacity:update');
  const available = { bizDate: source.workDate, id: '80', version: 0, working: true, occupied: '0', capacity: '460' };
  api.previewTeam.mockResolvedValue({
    data: [
      { source, target: available, linked: true },
      { source: pinned, target: { ...available, id: '81', bizDate: pinned.workDate }, linked: false },
      { source: tomorrow, target: { ...available, id: '82', bizDate: tomorrow.workDate, occupied: '2' }, linked: true },
    ],
  });
  api.refreshTeam.mockResolvedValue({ data: 1 });
  const { root, popup, load, table, selection, choose, change } = await preview(true);
  expect(content(root)).not.toContain('预览标准工时');
  await load();
  await settle();
  const rows = table()['data-source'];
  expect(rows[0].nextLimit).toBe('437');
  expect(rows[0].regularPersonHours).toBe('80');
  expect(rows[0].extraPersonHours).toBe('7.5');
  expect(rows[1].status).toBe('保留独立设置');
  expect(rows[2].status).toBe('已有排产');
  await choose(source.workDate, pinned.workDate, tomorrow.workDate);
  expect(selection().selectedRowKeys).toEqual([source.workDate]);
  await change('input-number', '11');
  expect(selection().selectedRowKeys).toEqual([]);
  await choose(source.workDate);
  const before = all(popup()).find((item) => item.type === 'table')!;
  await click(popup(), '刷新产线工时（1 天）');
  expect(all(popup()).find((item) => item.type === 'table')).toBe(before);
  expect(selection().selectedRowKeys).toEqual([]);
  expect(api.restoreScroll).toHaveBeenCalledOnce();
  expect(api.refreshTeam).toHaveBeenCalledExactlyOnceWith({
    teamId: '20',
    factoryId: '30',
    lineId: '40',
    minutesPerPiece: '11',
    teamVersion: 3,
    days: [{ id: '80', version: 0, source: { id: source.id, version: 4 } }],
  });
  expect(api.previewTeam).toHaveBeenCalledTimes(2);
  expect(api.applyStandards).not.toHaveBeenCalled();
});

it('跨期、撤权及迟到的预览都不能写入，结果未知后必须重新核对', async () => {
  let finish!: (value: unknown) => void;
  api.previewStandards
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    )
    .mockResolvedValue({ data: [source] });
  api.applyStandards.mockRejectedValueOnce(new Error('connection'));
  const { root, popup, controls, change, load, choose, selection } = await preview();
  const pending = load();
  await settle();
  expect(controls('spin')[0].spinning).toBe(true);
  await change('range-picker', ['2026-12-01', '2027-01-01']);
  finish({ data: [source] });
  await pending;
  await load();
  await settle();
  expect(controls('table')).toHaveLength(0);
  expect(api.previewStandards).toHaveBeenCalledTimes(1);
  await change('range-picker', [source.workDate, source.workDate]);
  await load();
  await settle();
  await choose(source.workDate);
  await click(popup(), '应用标准工时（1 天）');
  expect(controls('alert')[0].message).toContain('请求结果未知');
  expect(selection().selectedRowKeys).toEqual([]);
  denied.add('personnelCapacity.extraPeople');
  await settle();
  expect(controls('table')).toHaveLength(0);
  expect(content(root)).not.toContain('预览标准工时');
  expect(api.applyStandards).toHaveBeenCalledTimes(1);
});
