import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { PAGE_SIZE } from '/@/constants/common-const';
import type { Line, Operation } from '/@/api/business/mps/order/order-model';
import PickRows from '../components/pick.vue';

const api = vi.hoisted(() => ({ read: vi.fn(), warning: vi.fn(), active: true, hidden: new Set<string>() }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/api/business/mps/order/order-api', () => ({ mpsApi: { operations: api.read } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.active }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true, hasPermission: () => true,
    canViewField: (resource: string, field: string) => !api.hidden.has(resource + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({
  message: { warning: api.warning }, theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

let unmount: () => void;
const operations = ['打样', '裁剪', '锁边', '包装'].map((name, i) =>
  ({ id: '9007199254740993' + i, operationCode: 'WX-' + i, operationName: name, workHours: '0.01' }));
const [sample, cut, sew, pack] = operations;
beforeEach(() => {
  api.active = true;
  api.hidden.clear();
  api.read.mockImplementation(async (keyword?: string) => ({
    data: keyword ? operations.filter((row) => row.operationName.includes(keyword)) : operations.slice(0, 3),
  }));
});
afterEach(() => unmount?.());

async function mount(source?: Line[]) {
  const root = node('root');
  const append = vi.fn();
  const app = renderer.createApp(PickRows, {
    group: source ? 'lines' : 'steps', source: source ?? [], lines: [], onLines: append, onSteps: append,
  });
  for (const name of ['modal', 'button', 'space', 'input-search', 'pagination', 'alert']) app.component('a-' + name, container(name));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () =>
      h('table', attrs, (attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? [])),
  }));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const find = (name: string) => all(root).find((item) => item.type === name)!.props;
  const header = (field: string) => all(root).find((item) => item.type === 'header' && item.props.field === field)!.props;
  const selection = () => find('table')['row-selection'];
  const check = async (...ids: string[]) => { selection().onChange(ids); await settle(); };
  const search = async (term: string) => {
    const input = find('input-search');
    input['onUpdate:value'](term);
    input.onSearch();
    await settle();
  };
  const shown = () => find('table').dataSource;
  return { root, append, find, header, selection, check, search, shown };
}

it('换页和关键词只改变当前页勾选，跨页带入必须先核对，可以逐条取消', async () => {
  const source = Array.from({ length: PAGE_SIZE + 1 }, (_, index) => ({
    productionLineId: '9007199254740993' + index, itemId: '1', itemCode: 'K01', available: '5', color: index === PAGE_SIZE ? '红' : '蓝',
  }));
  const { root, append, check, find, selection, search, shown } = await mount(source);
  const first = source[0], last = source[PAGE_SIZE];
  await check(first.productionLineId);
  find('pagination').onChange(2, PAGE_SIZE);
  await settle();
  expect(shown()).toEqual([last]);
  expect(selection().selectedRowKeys).toEqual([]);
  await check(last.productionLineId);
  await search('蓝');
  expect(selection().selectedRowKeys).toEqual([first.productionLineId]);
  await check();
  await search('红');
  expect(selection().selectedRowKeys).toEqual([last.productionLineId]);
  await search('蓝');
  await check(first.productionLineId);
  await click(root, '核对全部已选（2）');
  expect(append).not.toHaveBeenCalled();
  expect(shown()).toEqual([last, first]);
  await check(first.productionLineId);
  await click(root, '带入所选');
  expect(append).toHaveBeenCalledWith([first]);
});

it('切换工序关键词、表头筛选、回看及取消始终按勾选顺序带入，页面排序不决定工序顺序', async () => {
  const { root, append, check, search, header, shown, selection } = await mount();
  await check(cut.id);
  await check(sample.id, cut.id);
  header('operationName').onFilter('锁边');
  await settle();
  expect(shown()).toEqual([sew]);
  await check(sew.id);
  header('operationName').onFilter('');
  await settle();
  expect(api.read).toHaveBeenCalledOnce();
  await search('包装');
  await check(pack.id);
  await click(root, '核对全部已选（4）');
  expect(shown()).toEqual([cut, sample, sew, pack]);
  await check(cut.id, sew.id, pack.id);
  await click(root, '返回候选');
  expect(selection().selectedRowKeys).toEqual([pack.id]);
  await click(root, '核对全部已选（3）');
  await click(root, '带入所选');
  expect(append).toHaveBeenCalledWith([cut, sew, pack]);
  expect(api.read).toHaveBeenCalledTimes(4);
});

it('往次查询的工序失效时不部分带入，可继续清空有效勾选', async () => {
  const { root, append, check, search, selection } = await mount();
  await check(cut.id);
  await search('包装');
  await check(pack.id);
  await click(root, '核对全部已选（2）');
  api.read.mockImplementation(async (term) => ({ data: term ? [pack] : [] }));
  await click(root, '带入所选');
  expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('失效选择'));
  expect(append).not.toHaveBeenCalled();
  expect(selection().selectedRowKeys).toEqual([pack.id]);
  await click(root, '清空已选');
  expect(content(root)).toContain('已选 0 行');
});

it('同一关键词跨页复核只重查一次，工序工时变化时保留其余已选', async () => {
  const data = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => ({
    id: '9107199254740993' + i, operationName: '工序' + i, workHours: '0.125',
  }));
  api.read.mockResolvedValueOnce({ data });
  const { root, append, check, find, selection } = await mount();
  await check(data[0].id);
  find('pagination').onChange(2, PAGE_SIZE);
  await settle();
  await check(data[PAGE_SIZE].id);
  await click(root, '核对全部已选（2）');
  api.read.mockResolvedValueOnce({ data: [{ ...data[0], workHours: '2' }, ...data.slice(1)] });
  await click(root, '带入所选');
  expect(api.read).toHaveBeenCalledTimes(2);
  expect(append).not.toHaveBeenCalled();
  expect(selection().selectedRowKeys).toEqual([data[PAGE_SIZE].id]);
});

it('迟到响应、会话失效均不能覆盖当前查询或带入，未授权编码不参与提示', async () => {
  let resolve!: (response: { data: Operation[] }) => void;
  api.read.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  api.hidden.add('processOperation.code');
  const { root, append, check, search, shown, find } = await mount();
  expect(find('input-search').placeholder).not.toContain('编码');
  await search('包装');
  resolve({ data: [sample] });
  await settle();
  expect(shown()).toEqual([pack]);
  await check(pack.id);
  api.active = false;
  await click(root, '带入所选');
  expect(append).not.toHaveBeenCalled();
});

it('无来源工序查询字段权不请求候选', async () => {
  api.hidden.add('processOperation.name');
  await mount();
  expect(api.read).not.toHaveBeenCalled();
});
