import { beforeEach, expect, it, vi } from 'vitest';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import Form from '../form.vue';

const env = vi.hoisted(() => ({
  history: vi.fn(),
  detail: vi.fn(),
  error: vi.fn(),
  canHistory: true,
  lines: true,
  session: 1,
}));
vi.mock('/@/api/business/product/pattern/pattern-api', () => ({ patternApi: () => env }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => key.endsWith(':query') || (key.endsWith(':history') && env.canHistory),
    canViewField: (_: string, key: string) => env.lines && key === 'actions',
    canEditField: () => false,
  }),
}));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => env.session, isCurrentSession: (s: number) => s === env.session }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: env.error } }));
vi.mock('ant-design-vue', () => ({ message: {} }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({ load: vi.fn(), discardLoad: vi.fn(), ready: { value: true }, dirty: { value: false } }),
}));
vi.mock('/@/components/business/design/row-columns', () => ({ provideRowSheet: vi.fn(), useRowColumns: () => ({ columns: () => [] }) }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('inline') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('cell') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: container('picker') }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: container('summary') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('grid') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: { ...container('panel'), methods: { resetChanges: vi.fn() } },
}));

beforeEach(() => {
  vi.clearAllMocks();
  env.lines = env.canHistory = true;
  env.detail.mockImplementation((id: string) => ({ data: { id, version: 1, actions: [] } }));
  env.history.mockResolvedValue({ data: [] });
});

function mount(resource = 'productPattern') {
  const root = node('root');
  const app = renderer.createApp(Form, { resource });
  const controls = 'spin button alert collapse collapse-panel form row space tabs tab-pane list input textarea form-item col select popconfirm list-item';
  for (const name of controls.split(' ')) app.component('a-' + name, container(name));
  const form = app.mount(root) as unknown as { showModal: (id: string) => Promise<void> };
  const find = (name: string) => all(root).find((x) => x.type === name)?.props;
  async function change(tab: string) {
    find('tabs')!['onUpdate:activeKey'](tab);
    await settle();
  }
  return { root, form, change, find, close: () => app.unmount() };
}

it('版单先打开资料，仅在第一次查看变更记录时查询，空结果也不重复请求', async () => {
  const vm = mount();
  try {
    await vm.form.showModal('1');
    expect(env.history).not.toHaveBeenCalled();
    await vm.change('history');
    await vm.change('actions');
    await vm.change('history');
    expect(env.history).toHaveBeenCalledTimes(1);
    expect(env.history).toHaveBeenCalledWith('1');
    expect(env.error).not.toHaveBeenCalled();
  } finally {
    vm.close();
  }
});

it('仅有历史标签时直接加载，失败可重试且不丢失当前记录', async () => {
  env.lines = false;
  env.history.mockRejectedValueOnce(new Error('连接失败'));
  const vm = mount('productCraftBank');
  try {
    await vm.form.showModal('2');
    await settle();
    expect(env.error).toHaveBeenCalledTimes(1);
    await click(vm.root, '重新加载变更记录');
    expect(env.history).toHaveBeenCalledTimes(2);
    expect(env.detail).toHaveBeenCalledTimes(1);
    expect(vm.find('panel')?.open).toBe(true);
  } finally {
    vm.close();
  }
});

it('记录切换后上一条的历史不能回填', async () => {
  let resolve!: (result: unknown) => void;
  env.history.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
  const vm = mount();
  try {
    await vm.form.showModal('3');
    await vm.change('history');
    vm.find('panel')!.onClose();
    await vm.form.showModal('4');
    await vm.change('history');
    resolve({ data: [{ action: '过期' }] });
    await settle();
    expect(vm.find('list')?.['data-source']).toEqual([]);
  } finally {
    vm.close();
  }
});

it('没有历史权限即使尝试切换标签也不请求', async () => {
  env.canHistory = false;
  const denied = mount();
  try {
    await denied.form.showModal('5');
    await denied.change('history');
    expect(env.history).not.toHaveBeenCalled();
  } finally {
    denied.close();
  }
});
