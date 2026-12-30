import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import type { CostPage } from '/@/api/business/finance/month-cost/month-cost-model';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import CostList from '/@/views/business/finance/month-cost/list.vue';
const mocks = vi.hoisted(() => ({
  get: vi.fn(), put: vi.fn(), post: vi.fn(), download: vi.fn(), confirm: vi.fn(), destroy: vi.fn(), success: vi.fn(),
  denied: new Set<string>(), current: true,
}));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.get, putRequest: mocks.put, postRequest: mocks.post, getDownload: mocks.download }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => mocks.current }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !mocks.denied.has(key),
    canEditField: () => true,
    canViewField: (resource: string, field: string) => !mocks.denied.has(resource + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: mocks.confirm }, message: { success: mocks.success }, theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  SearchOutlined: () => null, ReloadOutlined: () => null, DownloadOutlined: () => null, UpOutlined: () => null, DownOutlined: () => null,
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('warehouse') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup: (_, ctx) => () => ctx.attrs.open ? h('panel', ctx.attrs, ctx.slots.default?.()) : null,
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: container('report-note') }));

const warehouseId = '9007199254740993701';
const lot = { id: '9007199254740993703', batch: '00041', closing: '0.00000010', opening: '0.0000' };
const month = '2023-12';
const api = '/admin/finance/month-cost';
const response = (props: Partial<CostPage> = {}) => ({
  data: { warehouseName: '成品一仓', month, list: [lot], total: 42, version: 4, stockVersion: 9, book: '成品', canOperate: true, stockClosed: true, status: '草稿', ...props },
});
let cleanup: (() => void) | undefined;
async function mount() {
  const app = renderer.createApp(CostList);
  for (const name of ['modal', 'spin', 'input-number', 'form', 'form-item', 'row', 'date-picker', 'select', 'input', 'button', 'checkbox', 'alert', 'empty', 'space', 'card', 'tag', 'pagination', 'descriptions', 'descriptions-item'])
    app.component('a-' + name, container(name));
  app.directive('privilege', {});
  app.component('a-popover', defineComponent({
    setup: (_, ctx) => () => h('popover', [ctx.slots.default?.(), ctx.slots.content?.()]),
  }));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const find = (name: string, index = 0) => all(root).filter((n) => n.type === name)[index]?.props;
  const button = (label: string) => all(root).find((n) => n.type === 'button' && content(n).trim() === label)?.props;
  const query = async (period = month, warehouse = warehouseId) => {
    find('date-picker')['onUpdate:value'](period);
    find('warehouse')['onUpdate:value'](warehouse);
    find('warehouse').onChange();
    await settle();
  };
  return { root, find, button, query };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.denied.clear();
  mocks.current = true;
  mocks.confirm.mockImplementation(() => ({ destroy: mocks.destroy }));
  mocks.get.mockResolvedValue(response());
  mocks.post.mockResolvedValue({});
});
afterEach(() => cleanup?.());


describe('成本盘点与金额月结', () => {
  it('审核只提交仓月和版本，筛选只影响导出', async () => {
    const { root, query, find } = await mount();
    await query();
    const headers = { headerFilters: [{ field: 'batch', value: '004' }] };
    Object.assign(find('table').query, headers);
    find('table').onQueryChange();
    await settle();
    await click(root, '导出');
    expect(mocks.download).toHaveBeenCalledWith(api + '/exports', expect.objectContaining(headers));
    await click(root, '盘点审核');
    await mocks.confirm.mock.calls[0][0].onOk();
    expect(mocks.post).toHaveBeenCalledWith(api + '/approvals', { book: 'finished', warehouseId, month, version: 4, stockVersion: 9 });
  });
  it('锁期只允许授权解锁，隐藏强制反结操作', async () => {
    mocks.denied.add('finance:monthCost:force');
    mocks.get.mockResolvedValue(response({ status: '已锁期' }));
    const { query, button } = await mount();
    await query();
    expect(button('强制反月结')).toBeUndefined();
    expect(button('反月结')).toBeUndefined();
    expect(button('月调价')).toBeUndefined();
    expect(button('解锁')).toBeDefined();
  });
  it('价格撤权同时裁剪金额与差额，不能审核', async () => {
    mocks.denied.add('financeMonthCost.price');
    const { query, button, find } = await mount();
    await query();
    expect(find('table').columns.map((item: { dataIndex: string }) => item.dataIndex)).toEqual(
      ['itemCode', 'batch', 'opening', 'inbound', 'outbound', 'closing']);
    expect(button('盘点审核')?.disabled).toBe(true);
  });
  it('确认前撤换会话不允许继续提交', async () => {
    const { root, query } = await mount();
    await query();
    await click(root, '盘点审核');
    mocks.current = false;
    await mocks.confirm.mock.calls[0][0].onOk();
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it('入库成本撤权时加权列和入口消失，原盘点审核仍可执行', async () => {
    mocks.denied.add('financeMonthCost.inboundAmount');
    const { query, button, find } = await mount();
    await query();
    expect(button('核定入库成本')).toBeUndefined();
    expect(find('table').columns.map((item: { dataIndex: string }) => item.dataIndex))
      .toEqual(['itemCode', 'batch', 'opening', 'inbound', 'outbound', 'closing', 'openingAmount', 'price', 'amount', 'difference']);
    expect(button('盘点审核')?.disabled).toBe(false);
  });
  it('核定入库成本使用字符串批次和金额，不提交原月单价和衍生单价', async () => {
    mocks.get.mockResolvedValue(response({ list: [{ ...lot, inbound: '0.00000010', price: '1.02', weightedPrice: '3.1234' }] }));
    const { root, query, find } = await mount();
    await query();
    find('table').rowSelection.onChange([lot.id]);
    await settle();
    await click(root, '核定入库成本');
    expect(find('input-number').precision).toBe(2);
    find('input-number')['onUpdate:value']('90071992547409937.05');
    await settle();
    mocks.get.mockResolvedValueOnce(response({
      version: 5, list: [{ ...lot, inbound: '0.00000010', inboundAmount: '90071992547409937.05' }],
    }));
    await click(root, '保存入库成本');
    expect(mocks.put).toHaveBeenCalledWith(api + '/prices', {
      book: 'finished', warehouseId, month, version: 4, stockVersion: 9,
      prices: [{ lotId: lot.id, inboundAmount: '90071992547409937.05' }],
    });
    expect(find('modal').open).toBe(true);
    expect(find('input-number').value).toBe('90071992547409937.05');
    expect(find('table').customRow(lot)['aria-current']).toBe(true);
  });
  it('核定金额后需明确填入单价并保存，才提交本批次调价', async () => {
    mocks.get.mockResolvedValue(response({ list: [{ ...lot, inboundAmount: '138.00', price: '1.02', weightedPrice: '3.1234' }] }));
    const { root, query, find } = await mount();
    await query();
    find('table').rowSelection.onChange([lot.id]);
    await settle();
    await click(root, '月调价');
    expect(find('input-number').value).toBe('1.02');
    await click(root, '填入单价');
    expect(mocks.put).not.toHaveBeenCalled();
    const other = { ...lot, id: '9007199254740993803', price: '99' };
    mocks.get.mockResolvedValueOnce(response({ version: 6, stockVersion: 11, list: [other, { ...lot, price: '3.1234' }] }));
    await click(root, '保存调价');
    expect(mocks.put).toHaveBeenCalledWith(api + '/prices', expect.objectContaining({ prices: [{ lotId: lot.id, price: '3.1234' }] }));
    expect(find('modal').open).toBe(true);
    expect(find('input-number').value).toBe('3.1234');
    expect(find('table').customRow(lot)['aria-current']).toBe(true);
    expect(find('table').customRow(other)['aria-current']).toBeUndefined();
    find('input-number')['onUpdate:value']('3.1235');
    await settle();
    mocks.get.mockResolvedValueOnce(response({ version: 7, stockVersion: 11, list: [other] }));
    await click(root, '保存调价');
    expect(mocks.put).toHaveBeenLastCalledWith(api + '/prices', {
      book: 'finished', warehouseId, month, version: 6, stockVersion: 11, prices: [{ lotId: lot.id, price: '3.1235' }],
    });
    expect(find('modal').open).toBe(true);
    expect(find('input-number')).toBeUndefined();
    expect(find('alert').message).toContain('已保存');
    expect(find('table').customRow(other)['aria-current']).toBeUndefined();
  });
  it('月成本备注刷新保留原批次，下一次采用最新盘点和备注版本', async () => {
    const first = { ...lot, note: { version: 0, extensions: {} } };
    mocks.get.mockResolvedValueOnce(response({ list: [first] }));
    const { query, find } = await mount();
    await query();
    find('table').rowSelection.onChange([lot.id]);
    await settle();
    const note = () => find('report-note');
    expect(note().row.id).toBe(lot.id);
    const extensions = { channel: ['核定'] };
    await note().save({ version: 0, extensions });
    mocks.get.mockResolvedValueOnce(response({
      version: 5, list: [{ ...first, id: '9007199254740993903' }, { ...lot, note: { version: 1, extensions } }],
    }));
    await note()['refresh-after-save']();
    expect(note().row).toMatchObject({ id: lot.id, note: { version: 1, extensions } });
    await note().save({ version: 1, extensions: {} });
    expect(mocks.put).toHaveBeenLastCalledWith(api + '/notes', expect.objectContaining({ lotId: lot.id, version: 5, noteVersion: 1 }));
  });
});
