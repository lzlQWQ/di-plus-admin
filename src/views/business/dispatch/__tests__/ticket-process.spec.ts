import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { h, reactive, ref } from 'vue';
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
  api.hidden = reactive(new Set<string>());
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

it('工票切换再切回时拒绝旧档案选择和失效登录后的点击', async () => {
  const { find, ticket, value } = await mount();
  const pick = find('selector')!['onUpdate:value'];
  const id = ticket.value;
  ticket.value = '22';
  await settle();
  ticket.value = id;
  await settle();
  pick('88');
  expect(value.value).toBeUndefined();
  const table = find('table')!;
  api.current = false;
  table['row-selection'].onSelect(table['data-source'][0]);
  find('selector')!['onUpdate:value']('89');
  expect(value.value).toBeUndefined();
});

it('工价撤权即清空并重新取数，恢复后必须拿到新值才展示', async () => {
  api.read.mockResolvedValue({ data: [{ ...first, price: '11.11' }] });
  const { find } = await mount();
  const rows = () => find('table')!['data-source'];
  expect(rows()[0].price).toBe('11.11');
  api.hidden.add('processOperation.price');
  await settle();
  expect(rows()[0].price).toBeUndefined();
  api.read.mockResolvedValue({ data: [{ ...first, price: '12.12' }] });
  api.hidden.delete('processOperation.price');
  await settle();
  expect(rows()[0].price).toBe('12.12');
});

it('工序档案撤权时停止独立改选，恢复后不接受旧步骤或非主键值', async () => {
  const { find, value } = await mount();
  const old = find('table')!;
  api.hidden.add('processOperation.name');
  await settle();
  expect(find('selector')!.disabled).toBe(true);
  expect(find('table')).toBeUndefined();
  api.hidden.clear();
  await settle();
  old['row-selection'].onSelect(old['data-source'][0]);
  find('selector')!['onUpdate:value']('001');
  expect(value.value).toBeUndefined();
  find('selector')!['onUpdate:value']('111');
  expect(value.value).toBe('111');
});

it('拒绝重复步骤及无效工序主键', async () => {
  api.read.mockResolvedValueOnce({ data: [first, first] }).mockResolvedValueOnce({ data: [{ ...first, processId: '0' }] });
  const { find, root } = await mount();
  expect(find('table')).toBeUndefined();
  await click(root, '重试');
  expect(find('table')).toBeUndefined();
  expect(find('alert')!.message).toContain('加载失败');
});
