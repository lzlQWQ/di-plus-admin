import { afterEach, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Physical } from '/@/api/business/quality/physical/physical-model';
import List from '../list.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(), open: vi.fn(), paper: vi.fn(), warning: vi.fn(), report: vi.fn(), current: true,
}));
const denied = reactive(new Set<string>());
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, getDownload: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.report } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) }, message: { warning: api.warning }, Modal: {} }));
vi.mock('@ant-design/icons-vue', () => ({ SearchOutlined: () => null, ReloadOutlined: () => null, PlusOutlined: () => null }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/supply/inspection/print-inspection', () => ({ printPaper: api.paper }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('number') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('../form.vue', () => ({ default: { setup: () => ({ showModal: api.open, requestClose: () => true }), render: () => null } }));

const rows: Physical[] = ['红色', '藏青'].map((color, index) => ({
  id: '900719925474099' + index,
  version: 2,
  sourceType: 'OrderColor',
  sourceId: '100' + index,
  sourceNumber: '订单 / A / PO 1 / ' + color,
  number: 'PH-0' + index,
  status: index ? 'SUBMITTED' : 'APPROVED',
  passed: !index,
  tests: [{ testName: '缩水率', lowerLimit: '-0.01', measured: '0.000000', passed: !index, reportImages: [{ id: '91', fileName: '禁止打印.jpg' }] }],
}));
let dispose: () => void;
afterEach(() => {
  dispose?.();
  api.current = true;
  denied.clear();
  vi.resetAllMocks();
});
async function mount(records: Physical[] = rows) {
  api.get.mockResolvedValueOnce({ data: { list: records, total: records.length } });
  const root = node('root');
  const app = renderer.createApp(List);
  app.directive('privilege', {});
  for (const name of ['form', 'form-item', 'row', 'button', 'input', 'space', 'card', 'pagination', 'alert', 'tag', 'modal', 'result']) {
    app.component('a-' + name, container(name));
  }
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  const select = async (selected = records) => {
    all(root).find((element) => element.type === 'table')!.props.rowSelection.onChange(selected.map(({ id }) => id));
    await settle();
  };
  const button = () => all(root).find((element) => element.type === 'button' && content(element).includes('合并打印'));
  return { root, select, button };
}

it('新增送检要求来源可见且能新增填写、状态可见。撤权后旧按钮也不能打开表单', async () => {
  const { root } = await mount();
  const add = () => all(root).find((item) => item.type === 'button' && content(item).trim() === '新增送检');
  for (const key of [
    'quality:physical:add',
    'qualityPhysical.status',
    'qualityPhysical.sourceType',
    'qualityPhysical.sourceId',
    'qualityPhysicalCreate.sourceType',
    'qualityPhysicalCreate.sourceId',
  ]) {
    const invoke = add()!.props.onClick;
    denied.add(key);
    await invoke();
    await settle();
    expect(add()).toBeUndefined();
    expect(api.open).not.toHaveBeenCalled();
    denied.delete(key);
    await settle();
  }
  denied.add('qualityPhysicalCreate.remark');
  await click(root, '新增送检');
  expect(api.open).toHaveBeenCalledOnce();
  expect(api.open).toHaveBeenCalledWith();
  expect(api.get).toHaveBeenCalledTimes(1);
});

it('单号与同单色行来源可完整换行，长说明仍保留省略显示', async () => {
  const { root } = await mount();
  const { columns } = all(root).find((element) => element.type === 'table')!.props;
  const column = (key: string) => columns.find((item: { dataIndex: string }) => item.dataIndex === key);
  expect(column('number').ellipsis).toBe(false);
  expect(column('sourceId').ellipsis).toBe(false);
  expect(column('remark').ellipsis).toBe(true);
});

it('单选仍开原预览，多选携带每份完整主键和重复版本值，逐份打印状态、判定与零值', async () => {
  const { root, select } = await mount();
  await select([rows[0]]);
  await click(root, '打印');
  expect(api.open).toHaveBeenCalledWith(rows[0].id, true);
  await select();
  api.get.mockResolvedValueOnce({ data: rows });
  await click(root, '合并打印（2）');
  expect(api.get).toHaveBeenLastCalledWith('/admin/quality/physical/order-color-prints', { ids: rows.map((row) => row.id), versions: [2, 2] });
  const text = JSON.stringify(api.paper.mock.calls[0][0]);
  for (const value of ['红色', '藏青', '已提交', '已审核', '不合格', '"value":"0"']) expect(text).toContain(value);
  for (const value of ['禁止打印', rows[0].id, 'sourceId', 'rowExtensions']) expect(text).not.toContain(value);
});

it('不同来源不能合报，撤销打印权后无按钮', async () => {
  const { root, select, button } = await mount([rows[0], { ...rows[1], sourceType: 'Inbound' }]);
  await select();
  expect(button()?.props.disabled).toBe(true);
  expect(all(root).find((item) => item.type === 'alert')?.props.message).toContain('同一张生产订单');
  denied.add('quality:physical:print');
  await settle();
  expect(button()).toBeUndefined();
  expect(api.get).toHaveBeenCalledTimes(1);
});

it('响应缺单、错版、缺项目或跨单被拒时，不打印其中任何一份', async () => {
  const { root, select } = await mount();
  await select();
  for (const data of [[rows[0]], [rows[0], { ...rows[1], version: 3 }], [rows[0], { ...rows[1], tests: [] }]]) {
    api.get.mockResolvedValueOnce({ data });
    await click(root, '合并打印（2）');
  }
  api.get.mockRejectedValueOnce(new Error('跨单'));
  await click(root, '合并打印（2）');
  expect(api.report).toHaveBeenCalledOnce();
  expect(api.warning).toHaveBeenCalledTimes(3);
  expect(api.paper).not.toHaveBeenCalled();
});

it('等待合报期间禁用重复操作，切换会话后不使用迟到响应', async () => {
  const { select, button } = await mount();
  await select();
  let finish!: (data: unknown) => void;
  api.get.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const printing = button()!.props.onClick();
  await settle();
  expect(button()?.props.loading).toBe(true);
  await button()!.props.onClick();
  expect(api.get).toHaveBeenCalledTimes(2);
  api.current = false;
  finish({ data: rows });
  await printing;
  await settle();
  expect(button()?.props.loading).toBe(false);
  expect(api.paper).not.toHaveBeenCalled();
});

it('没有实测查看权限时隐藏实测和判定，项目权限撤回后整批禁用', async () => {
  denied.add('qualityPhysical.measured');
  const { root, select, button } = await mount();
  await select();
  api.get.mockResolvedValueOnce({ data: rows });
  await click(root, '合并打印（2）');
  expect(JSON.stringify(api.paper.mock.calls[0][0])).not.toMatch(/实测|判定|合格/);
  denied.add('qualityPhysical.testName');
  await settle();
  expect(button()?.props.disabled).toBe(true);
});
