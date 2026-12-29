import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import Adjustment from '../adjustment.vue';

const api = vi.hoisted(() => ({ history: vi.fn(), prices: vi.fn(), apply: vi.fn(), confirm: vi.fn(), warning: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/api/business/order/order-api', () => ({ adjustmentApi: { apply: api.apply }, getAdjustmentHistory: api.history, purchasePriceHistory: api.history, updatePurchasePrices: api.prices }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true, canEditField: () => true }) }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { warning: api.warning, success: vi.fn() },
  Modal: { confirm: api.confirm },
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('../po-input.vue', () => ({ default: container('po') }));

let unmount: () => void;
afterEach(() => unmount?.());

function mount(count: number, denied = new Set<string>(), priceKind?: 'fabricPurchase' | 'accessoryPurchase') {
  const root = node('root');
  const order = reactive({
    id: '100',
    version: 1,
    status: 'APPROVED',
    lines: Array.from({ length: count }, (_, index) => ({ id: String(201 + index), quantity: String(count - index), po: 'PO' + index })),
  });
  const view = (key: string) => !denied.has(key);
  const app = renderer.createApp(Adjustment, { order, priceKind, activeTab: true, busy: false, can: () => true, view, lineView: view });
  for (const name of ['a-button', 'a-space', 'a-empty', 'a-modal', 'a-pagination', 'a-textarea', 'a-tag', 'a-alert', 'a-input-number'])
    app.component(name, container(name));
  app.component(
    'a-table',
    defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () => {
          const columns = attrs.columns as { dataIndex: string }[];
          return h('table', attrs, [
            ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...(attrs.dataSource as object[]).map((record) =>
              h(
                'tr',
                columns.map((column) => h('td', slots.bodyCell?.({ column, record, text: Reflect.get(record, column.dataIndex) }) ?? []))
              )
            ),
          ]);
        },
    })
  );
  app.mount(root);
  unmount = () => app.unmount();
  const find = (type: string, index = 0) => all(root).filter((n) => n.type === type)[index].props;
  const header = (field: string) => all(root).find((n) => n.type === 'header' && n.props.field === field)!.props;
  return { root, order, find, header };
}

describe('生产订单调整选择与历史', () => {
  it('本地先查排后分页，修改随原行保存，隐藏行需复核，版本变化禁止旧确认', async () => {
    const { root, order, find, header } = mount(11);
    expect(find('operator', 1)['table-id']).toBe(31401);
    header('quantity').onSort();
    await settle();
    find('po')['onUpdate:value']('新值');
    find('a-textarea')['onUpdate:value']('客户调整');
    find('a-pagination').onChange(2, 10);
    await settle();
    expect(find('po').value).toBeUndefined();
    header('requestedPo').onFilter('新值');
    await settle();
    expect(find('po').value).toBe('新值');
    await click(root, '提交调整申请');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('核对全部调整行'));
    expect(api.confirm).not.toHaveBeenCalled();
    await click(root, '提交调整申请');
    order.version++;
    await api.confirm.mock.lastCall![0].onOk();
    expect(api.apply).not.toHaveBeenCalled();
    await click(root, '提交调整申请');
    await api.confirm.mock.lastCall![0].onOk();
    expect(api.apply).toHaveBeenCalledWith(expect.objectContaining({ changes: [{ id: '211', po: '新值' }] }));
  });

  it('历史声明授权列，跨页查排传服务端，空结果仍可清除，慢响应不能覆盖最新一页', async () => {
    const { root, find, header } = mount(1, new Set(['requestedPo', 'updateBy']));
    api.history.mockResolvedValue({ data: { list: [{ id: '1', oldQuantity: '1' }], total: 35 } });
    await click(root, '调整历史');
    expect(find('operator')['table-id']).toBe(31402);
    const keys = find('table').columns.map((col: { dataIndex: string }) => col.dataIndex);
    expect(keys).not.toContain('oldPo');
    expect(keys).not.toContain('operatorName');
    expect(keys).toContain('newQuantity');
    find('a-pagination').onChange(2, 10);
    await settle();
    expect(api.history).toHaveBeenCalledWith('100', 2, 10, {});
    let resolve!: (value: unknown) => void;
    api.history.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    header('newQuantity').onSort();
    await settle();
    expect(api.history).toHaveBeenLastCalledWith('100', 1, 10, { headerSort: { field: 'newQuantity', asc: true } });
    api.history.mockResolvedValueOnce({ data: { list: [], total: 0 } });
    header('reply').onFilter('驳回');
    await settle();
    expect(api.history).toHaveBeenLastCalledWith('100', 1, 10, expect.objectContaining({ headerFilters: [{ field: 'reply', value: '驳回' }] }));
    resolve({ data: { list: [{ id: '2' }], total: 20 } });
    await settle();
    expect(find('table').dataSource).toEqual([]);
    await click(root, '清除查排');
    expect(find('table').dataSource[0].id).toBe('1');
  });
});

describe('面辅料审后调价', () => {
  it('原币零价可调，调价接口只收到新价格与原明细标识，不能覆写 PO 和数量', async () => {
    const { root, find } = mount(2, new Set(), 'accessoryPurchase');
    expect(find('operator', 1)['table-id']).toBe(31417);
    expect(find('operator')['table-id']).toBe(31416);
    find('a-input-number')['onUpdate:value']('0');
    find('a-textarea')['onUpdate:value']('  供应商优惠  ');
    await settle();
    await click(root, '确认调价');
    await api.confirm.mock.lastCall![0].onOk();
    expect(api.prices).toHaveBeenCalledWith('accessoryPurchase', { id: '100', version: 1, reason: '供应商优惠', changes: [{ id: '201', price: '0' }] });
    api.history.mockResolvedValue({ data: { list: [], total: 0 } });
    await click(root, '调整历史');
    expect(api.history).toHaveBeenLastCalledWith('accessoryPurchase', '100', 1, 10, {});
    const keys = find('table').columns.map((col: { dataIndex: string }) => col.dataIndex);
    expect(keys).toContain('oldPrice');
    expect(keys).not.toContain('newPo');
    expect(keys).not.toContain('newQuantity');
  });

  it('单价不可见时不渲染改价输入框和调价历史', () => {
    const { root } = mount(1, new Set(['price']), 'fabricPurchase');
    expect(all(root).filter((n) => n.type === 'a-input-number' || n.type === 'a-modal')).toEqual([]);
  });
});
