import { afterEach, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '/@/views/business/personnel/capacity/list.vue';

const api = vi.hoisted(() => ({ queryPage: vi.fn(), queryDetail: vi.fn(), update: vi.fn() }));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/personnel/capacity/capacity-api', () => ({ capacityApi: api }));
vi.mock('/@/api/business/personnel/employee/employee-api', () => ({ employeeApi: {} }));
vi.mock('/@/api/business/personnel/team/team-api', () => ({ teamApi: {} }));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({}) }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({}) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: () => true,
  }),
}));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: vi.fn() },
  message: { success: vi.fn(), warning: vi.fn() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null, ReloadOutlined: () => null, SearchOutlined: () => null }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/support/dict-select/index.vue', () => ({ default: container('dict') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('select') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: container('tools') }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filter') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({ dirty: { value: false }, load: vi.fn(), validate: () => true, attach: (data: object) => data }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { slots, attrs, expose }) {
      expose({ resetChanges: vi.fn(), requestClose: () => true });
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
  extraPeople: 2,
  extraHours: '0.75',
  personHours: '87.50',
};
const second = { ...first, id: '9007199254740994', hours: '0.00', extraHours: '0.00', personHours: '0.00' };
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
  for (const name of 'result alert row col input input-number button card form-item form-item-rest space spin pagination typography-text date-picker checkbox checkbox-group tree-select timeline timeline-item descriptions descriptions-item'.split(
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
