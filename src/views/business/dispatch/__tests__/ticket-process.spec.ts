import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Picker from '../ticket-process-picker.vue';

const api = vi.hoisted(() => ({ read: vi.fn(), hidden: new Set<string>(), current: true }));
vi.mock('/@/api/business/dispatch/dispatch-api', () => ({ dispatchApi: { ticketProcesses: api.read } }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('selector') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !api.hidden.has(key),
    canViewField: (r: string, k: string) => !api.hidden.has(r + '.' + k),
  }),
}));
const first = { stepId: '9007199254740997', processId: '9007199254740999', processName: '门襟' };
const second = { ...first, stepId: '9007199254740998' };
let unmount: () => void;
beforeEach(() => {
  api.read.mockReset().mockResolvedValue({ data: [first, second] });
  api.hidden.clear();
  api.current = true;
});
afterEach(() => unmount?.());

async function mount() {
  const ticket = ref('9007199254741999');
  const disabled = ref(false);
  const value = ref<string>();
  const root = node('root');
  const app = renderer.createApp(() => h(Picker, {
    ticketId: ticket.value,
    disabled: disabled.value,
    value: value.value,
    'onUpdate:value': (id?: string) => { value.value = id; },
  }));
  for (const name of ['alert', 'spin', 'button']) app.component('a-' + name, container(name));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find((item) => item.type === type)?.props;
  return { root, ticket, disabled, value, find };
}

it('同一工序的不同制单步骤可分别定位，选中只传档案主键，独立改选清除行选中', async () => {
  const { find, value, disabled, ticket } = await mount();
  expect(api.read).toHaveBeenCalledWith(ticket.value);
  const table = () => find('table')!;
  const rows = table()['data-source'];
  table()['row-selection'].onSelect(rows[1]);
  await settle();
  expect(value.value).toBe(first.processId);
  expect(table()['row-selection'].selectedRowKeys).toEqual([second.stepId]);
  table()['custom-row'](rows[0]).onClick();
  await settle();
  expect(table()['row-selection'].selectedRowKeys).toEqual([first.stepId]);
  find('selector')!['onUpdate:value']('9');
  await settle();
  expect(value.value).toBe('9');
  expect(table()['row-selection'].selectedRowKeys).toEqual([]);
  disabled.value = true;
  await settle();
  table()['row-selection'].onSelect(rows[0]);
  expect(value.value).toBe('9');
});

it('只显示制单和档案均授权的列', async () => {
  api.hidden.add('processOperation.workHours');
  api.hidden.add('mpsOrder.price');
  api.hidden.add('processOperation.code');
  const { find } = await mount();
  expect(find('table')!.columns.map((c: { dataIndex: string }) => c.dataIndex)).toEqual(['processName']);
});

it.each(['mpsOrder.steps', 'mpsOrder.operationId', 'processOperation.checkState', 'product:item:query'])(
  '缺少 %s 的制单查询权限时不加载明细，仍保留独立选择',
  async (key) => {
    api.hidden.add(key);
    const { find } = await mount();
    expect(api.read).not.toHaveBeenCalled();
    expect(find('alert')!.message).toContain('无权');
    expect(find('selector')!.disabled).toBe(false);
  }
);

it('请求失败可以重试，空候选和后端拒绝相互区分', async () => {
  api.read.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ data: [] }).mockRejectedValueOnce({ data: { code: 30005 } });
  const { root, find, ticket } = await mount();
  expect(find('alert')!.message).toContain('加载失败');
  await click(root, '重试');
  expect(content(root)).toContain('没有已启用且已审核');
  ticket.value = '3';
  await settle();
  expect(find('alert')!.message).toContain('无权');
  expect(find('selector')).toBeDefined();
});

it('切票后丢弃晚到结果和旧行点击，登录失效后不回显', async () => {
  let finish!: (value: unknown) => void;
  api.read.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const { root, ticket, find, value } = await mount();
  expect(content(root)).toContain('正在查询');
  ticket.value = '2';
  await settle();
  const old = find('table')!;
  finish({ data: [] });
  await settle();
  expect(find('table')!['data-source']).toHaveLength(2);
  api.current = false;
  ticket.value = '3';
  await settle();
  expect(find('table')).toBeUndefined();
  old['row-selection'].onSelect(old['data-source'][0]);
  expect(value.value).toBeUndefined();
});
