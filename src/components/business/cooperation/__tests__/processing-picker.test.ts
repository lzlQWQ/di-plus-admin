import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { all, click, node, renderer, settle, container } from '/@/test-utils/renderer';
import Picker from '/@/components/business/cooperation/components/ProcessingBomPicker.vue';

const page = vi.hoisted(() => vi.fn());
const archives = vi.hoisted(() => vi.fn());
const warning = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: page, putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: () => true, canViewField: () => true, canEditField: () => true }),
}));
vi.mock('/@/components/business/cooperation/components/processing-archive', () => ({ resolveMaterials: archives }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('ant-design-vue', () => ({ message: { warning }, theme: { useToken: () => ({ token: ref({}) }) } }));

const path = '/admin/order/material-plan/page';
function order(id: string, bom: string, line: string, version = 1, unitName = '米') {
  return { id, version, orderNo: 'PO-' + id, lines: [{
    sourceOrderId: id, sourceOrderVersion: version, sourceBomId: bom, sourceLineIds: [line],
    itemId: 'ID-' + line, itemName: '面料' + line, accessoryFlag: false, unitName, plannedQty: '2.1050',
  }] };
}
const result = (...list: ReturnType<typeof order>[]) => ({ data: { list, total: 301 } });
let unmount: () => void;
beforeEach(() => {
  vi.resetAllMocks();
  archives.mockImplementation(async (rows: object[]) => rows.map(() => ({ unitName: '米' })));
});
afterEach(() => unmount?.());

async function mount(props = {}) {
  const append = vi.fn();
  const app = renderer.createApp(Picker, { write: () => true, onAppend: append, ...props });
  for (const name of ['modal', 'space', 'button', 'alert', 'input-search', 'radio-group', 'radio-button', 'pagination'])
    app.component('a-' + name, container(name));
  const root = node('root');
  const find = (name: string) => all(root).find((el) => el.type === name)!.props;
  unmount = () => app.unmount();
  app.mount(root);
  await settle();
  const selection = () => find('table').rowSelection;
  async function check(...keys: string[]) {
    selection().onChange(keys);
    await settle();
  }
  async function change(num: number) {
    find('pagination').onChange(num, find('pagination')['page-size']);
    await settle();
  }
  return { root, find, check, append, selection, change };
}

it('表头筛选排序、翻页及切换汇总都由服务端执行，每次仅请求一个结果页', async () => {
  page.mockResolvedValue(result());
  const { find, change } = await mount();
  expect(page).toHaveBeenCalledExactlyOnceWith(path, expect.objectContaining({ processingMode: 'LINES', pageNum: 1 }));
  await change(2);
  expect(page).toHaveBeenLastCalledWith(path, expect.objectContaining({ pageNum: 2 }));
  const headers = { headerFilters: [{ field: 'po', value: 'PO-A' }], headerSort: { field: 'plannedQty', asc: false } };
  Object.assign(find('table').query, headers);
  find('table').onQueryChange();
  await settle();
  expect(page).toHaveBeenLastCalledWith(path, expect.objectContaining({ ...headers, pageNum: 1 }));
  find('radio-group')['onUpdate:value'](true);
  await settle();
  expect(page).toHaveBeenCalledTimes(4);
  expect(page).toHaveBeenLastCalledWith(path, expect.objectContaining({ ...headers, processingMode: 'BOM', pageNum: 1 }));
  expect(find('pagination').total).toBe(301);
});

it('同一 BOM 不同配码可跨页选择，显式核对后一次带入，保留小数精度', async () => {
  page.mockImplementation(async (_, { pageNum }) => result(order('P', 'B', pageNum === 2 ? 'L2' : 'L1')));
  const { find, root, change, check, append } = await mount();
  await check('P/B/L1');
  expect(find('radio-group').disabled).toBe(true);
  await change(2);
  await check('P/B/L2');
  await click(root, '核对已选（2）');
  expect(archives).not.toHaveBeenCalled();
  await click(root, '带入所选（2）');
  expect(page).toHaveBeenCalledTimes(4);
  expect(append).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({ materialId: 'ID-L1', quantity: '2.105', lineType: 'BOM' }),
    expect.objectContaining({ materialId: 'ID-L2', quantity: '2.105', lineType: 'BOM' }),
  ]);
});

it('按订单加工禁止跨单勾选，清空后切换汇总方式不得恢复旧模式选择', async () => {
  page.mockResolvedValue(result(order('P', 'B', 'L'), order('Q', 'C', 'X')));
  const { root, find, selection, check } = await mount({ output: true });
  await check('P/B/BOM');
  expect(selection().getCheckboxProps(find('table')['data-source'][1]).disabled).toBe(true);
  await check('P/B/BOM', 'Q/C/BOM');
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('同一张生产订单'));
  expect(selection().selectedRowKeys).toEqual(['P/B/BOM']);
  await click(root, '清空选择');
  expect(find('radio-group').disabled).toBe(false);
  find('radio-group')['onUpdate:value'](false);
  await settle();
  expect(selection().selectedRowKeys).toEqual([]);
  expect(page).toHaveBeenLastCalledWith(path, expect.objectContaining({ processingMode: 'LINES' }));
});

it('已绑定生产单限定订单主键，按产出和用料合计剩余额度拦截超选并返回订单', async () => {
  page.mockResolvedValue(result(order('P', 'B', 'L'), order('Q', 'C', 'X'), order('P', 'D', 'Y')));
  const { root, find, check, append, selection } = await mount({ output: true, orderId: 'P', remaining: 1 });
  expect(page).toHaveBeenLastCalledWith(path, expect.objectContaining({ processingMode: 'BOM', orderId: 'P' }));
  expect(find('table')['data-source']).toHaveLength(2);
  await check('P/B/BOM', 'P/D/BOM');
  expect(selection().selectedRowKeys).toEqual([]);
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('500'));
  await check('P/B/BOM');
  expect(selection().getCheckboxProps(find('table')['data-source'][1]).disabled).toBe(true);
  await click(root, '带入所选（1）');
  expect(append).toHaveBeenCalledExactlyOnceWith(
    [expect.objectContaining({ sourceBomId: 'B', lineType: 'OUTPUT', materialId: 'ID-L' })],
    { value: 'P', label: 'PO-P' }
  );
});

it('前页订单版本变化时整批停止，失效项被移除且不读取物料档案', async () => {
  page.mockResolvedValueOnce(result(order('P', 'B', 'L'))).mockResolvedValueOnce(result(order('P', 'D', 'X')))
    .mockImplementation(async (_, { pageNum }) => pageNum === 2 ? result(order('P', 'D', 'X')) : result(order('P', 'B', 'L', 2)));
  const { root, check, change, append, selection } = await mount({ output: true });
  await check('P/B/BOM');
  await change(2);
  await check('P/D/BOM');
  await click(root, '核对已选（2）');
  await click(root, '带入所选（2）');
  expect(archives).not.toHaveBeenCalled();
  expect(append).not.toHaveBeenCalled();
  expect(selection().selectedRowKeys).toEqual(['P/D/BOM']);
});

it('复核期间关闭弹窗不再带入，档案迟到也不能回写', async () => {
  page.mockResolvedValue(result(order('P', 'B', 'X')));
  let finish!: () => void;
  archives.mockReturnValueOnce(new Promise((resolve) => { finish = () => resolve([{ unitName: '米' }]); }));
  const { root, check, append } = await mount();
  await check('P/B/X');
  const pending = click(root, '带入所选（1）');
  await settle();
  expect(archives).toHaveBeenCalledOnce();
  await click(root, '取消');
  finish();
  await pending;
  expect(append).not.toHaveBeenCalled();
});
