import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import PurchaseDemandPicker from '../purchase-demand-picker.vue';
import { PAGE_SIZE } from '/@/constants/common-const';

const api = vi.hoisted(() => ({ query: vi.fn(), blocked: new Set<string>(), valid: true, error: vi.fn(), warn: vi.fn() }));
vi.mock('/@/api/business/order/order-api', () => ({
  kinds: { fabricPurchase: { perm: 'order:fabricpurchase' }, accessoryPurchase: { perm: 'order:accessorypurchase' } },
}));
vi.mock('/@/api/business/order/material-plan/material-plan-api', () => ({ queryPlan: api.query }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.valid }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warn } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !api.blocked.has(key),
    canViewField: (resource: string, key: string) => !api.blocked.has(resource + '.' + key),
    canEditField: () => true,
  }),
}));
vi.mock('/@/components/business/design/reference-table', () => ({
  useReferenceAnchors: () => ({ changed: vi.fn(), visible: () => true }),
}));
vi.mock('/@/components/business/order/reference-columns', () => ({
  useMaterialColumns: () => [],
}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));

const row = {
  sourceOrderId: '9007199254740993101', sourceOrderVersion: 0, sourceBomId: '9007199254740993102',
  sourceLineIds: ['9007199254740993103'], sourceOrderNo: 'PO-1', itemId: '9007199254740993104',
  itemCode: 'M01', itemName: '材料', unitName: '米', plannedQty: '26', remainingQty: '7', accessoryFlag: false,
};
const head = { id: row.sourceOrderId, orderNo: row.sourceOrderNo, version: 0, approvalRequired: false };
const page = (record: object) => ({ data: { total: 1, list: [record] } });
const detail = (override = {}) => page({ ...head, lines: [{ ...row, ...override }] });
let stop: (() => void) | undefined;
async function show(accessoryFlag = false) {
  api.query.mockResolvedValueOnce(page(head)).mockResolvedValueOnce(detail({ accessoryFlag }));
  const root = node('root');
  const append = vi.fn();
  const app = renderer.createApp(PurchaseDemandPicker, {
    kind: accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase', editing: true, existing: [], remaining: 498, onAppend: append,
  });
  for (const name of ['a-modal', 'a-select', 'a-button', 'a-space', 'a-pagination']) app.component(name, container(name));
  const vm = app.mount(root) as unknown as { open(): void };
  stop = () => app.unmount();
  const props = (name: string) => all(root).find(item => item.type === name)!.props;
  vm.open();
  await settle();
  expect(api.query).toHaveBeenNthCalledWith(1, expect.objectContaining({ accessoryFlag, headersOnly: true }));
  await props('a-select').onChange(head.id);
  await settle();
  const table = props('table');
  const rows = table['data-source'] || table.dataSource;
  expect(rows).toHaveLength(1);
  const selection = table['row-selection'] || table.rowSelection;
  selection.onChange([rows[0].key]);
  await settle();
  return { root, modal: props('a-modal'), table, rows, append, props };
}
beforeEach(() => { vi.resetAllMocks(); api.blocked.clear(); api.valid = true; });
afterEach(() => { stop?.(); stop = undefined; });

describe('采购草稿选待采购物料', () => {
  it.each([true, false])('面辅类别 %s，单选分批并按原单重新核验，只发送新增物料行', async accessoryFlag => {
    const { append, props, modal } = await show(accessoryFlag);
    props('decimal')['onUpdate:value']('2.5');
    await settle();
    api.query.mockResolvedValueOnce(detail({ accessoryFlag }));
    await modal.onOk();
    expect(api.query).toHaveBeenLastCalledWith({ pageNum: 1, pageSize: PAGE_SIZE, orderId: head.id, accessoryFlag });
    expect(append).toHaveBeenCalledTimes(1);
    expect(append.mock.calls[0][0]).toEqual([expect.objectContaining({
      itemId: row.itemId, sourceLineIds: row.sourceLineIds, sourceOrderVersion: 0,
      productionNo: head.orderNo, quantity: '2.5',
    })]);
  });
  it('双击同一条只重查一次，未覆盖量变动时不带入旧值', async () => {
    const { root, table, rows, append } = await show();
    api.query.mockResolvedValueOnce(detail({ remainingQty: '3' }));
    const custom = table['custom-row'] || table.customRow;
    custom(rows[0]).onDblclick();
    custom(rows[0]).onDblclick();
    await settle();
    expect(api.query).toHaveBeenCalledTimes(3);
    expect(append).not.toHaveBeenCalled();
    expect(content(root)).toContain('未覆盖量或权限已变化');
  });
  it.each(['关闭', '撤权', '过期', '筛除'])('确认后发生%s，迟到响应不能追加到草稿', async action => {
    const { modal, table, append } = await show();
    let finish!: (response: unknown) => void;
    api.query.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const pending = modal.onOk();
    if (action === '关闭') modal.onCancel();
    if (action === '撤权') api.blocked.add('order:materialplan:transfer');
    if (action === '过期') api.valid = false;
    if (action === '筛除') table.onLocalRows([]);
    finish(detail());
    await pending;
    expect(append).not.toHaveBeenCalled();
  });
  it('复核异常保留草稿，允许用户再发起一次核对', async () => {
    const { modal, append, root } = await show();
    api.query.mockRejectedValueOnce(new Error('读失败')).mockResolvedValueOnce(detail());
    await modal.onOk();
    await settle();
    expect(append).not.toHaveBeenCalled();
    expect(content(root)).toContain('未带入任何明细');
    await modal.onOk();
    expect(append).toHaveBeenCalledTimes(1);
  });
});
