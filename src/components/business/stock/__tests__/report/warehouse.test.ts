import { RecordTable } from '/@/test-utils/reference-layout';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import StockReport from '../../report-list.vue';
import { reportConfig, filterConditions, columnsFor, movementLabel, reportFields } from '../../report-fields';
import { stockReportApi, type ReportKind, type ReportFilters } from '/@/api/business/stock/stock-report-api';
import { warningPurchaseApi, type WarningPurchase } from '/@/api/business/stock/warning-purchase-api';
import { canCreateWarning, warningLine } from '../../warning-purchase';

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), download: vi.fn(), navigate: vi.fn(), denied: new Set<string>(), dynamic: new Set<string>() }));
const purchase = vi.hoisted(() => ({ start: vi.fn(), post: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.get, putRequest: mocks.put, getDownload: mocks.download, postRequest: purchase.post }));
vi.mock('/@/components/business/order/form.vue', () => ({
  default: defineComponent({
    setup(_, context) {
      const open = ref(false);
      context.expose({
        open,
        startWarning(...args: [WarningPurchase, WarningPurchase[]?]) {
          open.value = true;
          purchase.start(...args);
        },
      });
      return () => (open.value ? h('div', [
        h('button', { onClick: () => context.emit('saved') }, '保存采购'),
        h('button', { onClick: () => (open.value = false) }, '关闭采购'),
      ]) : null);
    },
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.navigate }) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: mocks.dynamic,
    hasPermission: (key: string) => !mocks.denied.has(key),
    canViewField: (resource: string, field: string) => !mocks.denied.has(resource + '.' + field),
    canEditField: (resource: string, field: string) => !mocks.denied.has(resource + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn() }, theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('@ant-design/icons-vue', () => ({
  DownOutlined: () => null,
  UpOutlined: () => null,
  SearchOutlined: () => null,
  ReloadOutlined: () => null,
  SettingOutlined: () => null,
  DownloadOutlined: () => null,
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('warehouse') }));
const tableColumnApi = vi.hoisted(() => ({ queryColumns: vi.fn() }));
vi.mock('/@/api/support/table-column-api', () => ({ tableColumnApi }));
vi.mock('/@/store/modules/system/app-config', () => ({ useAppConfigStore: () => ({}) }));
vi.mock('/@/components/support/table-operator/table-column-modal.vue', () => ({ default: container('column-modal') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: RecordTable }));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: container('report-note') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup: (_, ctx) => () =>
      ctx.attrs.open ? h('panel', ctx.attrs, [ctx.slots.default?.(), ctx.slots.footer?.({ close: ctx.attrs.onClose })]) : null,
  }),
}));
const lotId = '9007199254740993535';
const groupKey = '9007199254740993628';
const warehouseId = '9007199254740993701';
const period = { dateStart: '2026-12-01', dateEnd: '2026-12-28' };
const kinds = Object.keys(reportConfig) as ReportKind[];
const enabled = () => true;
const data = (id: string) => ({
  data: { list: [{ id, itemCode: '0002', batch: '0200', opening: id === lotId ? '0.00000010' : '0.00000011', available: '10.00000000' }], total: 65 },
});
let cleanup: (() => void) | undefined;
async function mount(kind: ReportKind) {
  const app = renderer.createApp(StockReport, { kind });
  app.config.globalProperties.$privilege = (key: string) => !mocks.denied.has(key);
  for (const name of ['fullscreen-outlined', 'fullscreen-exit-outlined', 'redo-outlined', 'setting-outlined']) {
    app.component(name, { render: () => null });
  }
  for (const name of [
    'tooltip',
    'form',
    'form-item',
    'alert',
    'spin',
    'radio-group',
    'radio',
    'radio-button',
    'card',
    'row',
    'space',
    'range-picker',
    'date-picker',
    'time-picker',
    'input',
    'button',
    'select',
    'select-option',
    'checkbox',
    'pagination',
    'tab-pane',
    'tabs',
    'empty',
    'tag',
    'typography-text',
  ]) {
    app.component('a-' + name, container(name));
  }
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const find = (name: string, index = 0) => all(root).filter((n) => n.type === name)[index]?.props;
  async function detail(index: number) {
    const table = find('table', index);
    const row = table['data-source'][0];
    table.customRow(row).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    await settle();
  }
  return { root, find, detail };
}
beforeEach(() => {
  mocks.denied.clear();
  mocks.dynamic.clear();
  mocks.put.mockReset();
  tableColumnApi.queryColumns.mockReset().mockResolvedValue({ data: '' });
  mocks.get
    .mockReset()
    .mockImplementation(async (url: string, params: { groupKey?: string }) => data(url.includes('finished') || params.groupKey ? lotId : groupKey));
});
afterEach(() => cleanup?.());
function referenced(id?: string) {
  return { data: { columns: [{ code: 'ext_210', label: '来源备注' }],
    rows: id ? [{ id, values: { ext_210: '备注' + id } }] : [] } };
}

describe('成品库存款色与批次', () => {
  it('默认第一屏可核对实存、占用和可用，撤销任一字段权只移除相应列', () => {
    const columns = columnsFor('finished', 'main', enabled);
    expect(columns.slice(0, 7).map(c => c.dataIndex)).toEqual(['batch', 'warehouseName', 'itemCode', 'itemName', 'balance', 'reserved', 'available']);
    expect(columns.slice(0, 7).reduce((sum, c) => sum + c.width, 0)).toBeLessThanOrEqual(1060);
    expect(columnsFor('finished', 'main', key => key !== 'reserved')).toEqual(columns.filter(c => c.dataIndex !== 'reserved'));
  });
  it('改批后保持原窗口和选中批次，再次改批用回读的修订号和事件标记', async () => {
    const row = { id: lotId, batch: 'A1', warehouseName: '成品仓', itemCode: 'X1', balance: '10', reserved: '0', available: '10' };
    const base = { id: lotId, batch: 'A1', eventMark: '2', revision: '0', balance: '10' };
    const next = { ...base, eventMark: '9', revision: '5', batch: 'B2' };
    mocks.get.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
    const { root, find } = await mount('finished');
    find('table').rowSelection.onChange([lotId]);
    await settle();
    mocks.get.mockResolvedValueOnce({ data: [base] });
    await click(root, '批量改批');
    const input = () => all(root).find(el => el.type === 'input' && el.props.maxlength === 200)!.props;
    const update = async (batch: string, snapshot: typeof base) => {
      input()['onUpdate:value'](batch);
      await settle();
      mocks.put.mockResolvedValueOnce({ data: '变更记录编号' });
      mocks.get.mockResolvedValueOnce({ data: [snapshot] }).mockResolvedValueOnce({ data: { list: [{ ...row, batch }], total: 1 } });
      await click(root, '确认改批');
      await settle();
      expect(find('panel').open).toBe(true);
      expect(input().value).toBe(batch);
      expect(find('table').rowSelection.selectedRowKeys).toEqual([lotId]);
      expect(all(root).find(n => n.type === 'button' && content(n).trim() === '确认改批')?.props.disabled).toBe(true);
    };
    await update('B2', next);
    await update('C3', { ...next, revision: '8', batch: 'C3' });
    expect(mocks.put).toHaveBeenLastCalledWith('/admin/stock/finished/batches', {
      lots: [{ id: lotId, batch: 'B2', eventMark: '9', revision: '5' }], newBatch: 'C3',
    });
  });
  it('沿用台账条件取款色，批次下钻传递当前可见分组键', async () => {
    const { root, detail } = await mount('finished');
    mocks.get.mockResolvedValueOnce(data(groupKey));
    await click(root, 'SKC 看板');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/finished/skc', expect.objectContaining({ pageNum: 1 }));
    const index = all(root).filter((n) => n.type === 'table').findIndex((n) => n.props['data-source'][0].id === groupKey);
    expect(index).toBeGreaterThanOrEqual(0);
    await detail(index);
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/finished/skc/lots', expect.objectContaining({ groupKey }));
    await click(root, '返回款色');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/finished/skc', expect.objectContaining({ pageNum: 1 }));
  });
  it('撤销操作或修改权时隐藏风险操作，同时保留原台账', async () => {
    mocks.denied.add('stock:finished:skc');
    mocks.denied.add('stockFinished.newBatch');
    mocks.denied.add('stockAdjustCreate.quantity');
    const { root } = await mount('finished');
    expect(content(root)).not.toContain('SKC 看板');
    expect(content(root)).not.toContain('批量改批');
    expect(content(root)).not.toContain('合并批次');
    expect(content(root)).toContain('占用与追溯');
  });
  it('批次确认前再次核量，选择后实存已变则拒绝继续', async () => {
    const row = { id: lotId, batch: 'A1', warehouseName: '成品仓', itemCode: 'X1', balance: '10', reserved: '0', available: '10' };
    mocks.get.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
    const { root, find } = await mount('finished');
    find('table').rowSelection.onChange([lotId]);
    await settle();
    mocks.get.mockResolvedValueOnce({ data: [{ id: lotId, batch: 'A1', eventMark: '2', revision: '0', balance: '9' }] });
    await click(root, '批量改批');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/finished/snapshots', { ids: lotId });
    expect(find('alert').type).toBe('error');
    expect(all(root).find((n) => n.type === 'button' && content(n).trim() === '确认改批')?.props.disabled).toBe(true);
  });
});
describe('库存预警转采购', () => {
  const source: WarningPurchase = {
    id: groupKey,
    category: '面料',
    itemId: lotId,
    itemCode: '0002',
    itemName: '测试面料',
    warehouseName: 'W1 · 面料仓',
    unit: '米',
    balance: '3',
    reserved: '1',
    available: '2',
    lowerQuantity: '10',
    upperQuantity: '20',
    draftQuantity: '1',
    transitQuantity: '4',
    suggestedQuantity: '13.00000000',
    purchaseHistory: [{ id: warehouseId, orderNo: 'CG001', status: 'DRAFT', quantity: '1' }],
  };
  async function select() {
    mocks.get.mockResolvedValueOnce({ data: { list: [source, { ...source, id: lotId, category: '成品' }], total: 2 } });
    const view = await mount('warning');
    view.find('table').rowSelection.onChange([groupKey]);
    await settle();
    return view;
  }
  it('预警单行按物料与历史采购主键显示，只保留删除单的历史文本', async () => {
    mocks.dynamic.add('materialItem').add('fabricPurchase');
    const { root, find } = await select();
    const removed = { id: '57', orderNo: 'CG002', status: 'DELETED', quantity: '4' };
    const current = { ...source, purchaseHistory: [...source.purchaseHistory, removed] };
    mocks.get.mockResolvedValueOnce({ data: current }).mockImplementation(async (_url, params) => referenced(params.ids));
    await click(root, '预警转采购');
    await vi.waitFor(() => expect(content(root)).toContain('备注' + lotId));
    expect(mocks.get).toHaveBeenCalledWith('/admin/pageFields/materialItem/references', { view: 'detail', ids: lotId });
    expect(mocks.get).toHaveBeenCalledWith('/admin/pageFields/fabricPurchase/references', { view: 'detail', ids: warehouseId });
    const column = find('table').columns.find((c: { reference?: boolean }) => c.reference);
    expect(column.companyDisplay(current.purchaseHistory[0])).toBe('备注' + warehouseId);
    expect(column.companyDisplay(removed)).toBe('—');
    expect(find('table')['data-source']).toEqual(current.purchaseHistory);
    expect(warningLine(current)).not.toHaveProperty('ext_210');
  });
  it('合并辅料预警按物料键批读并随当前行切换采购来源，历史单号不作主键', async () => {
    mocks.dynamic.add('materialAccessory').add('accessoryPurchase').add('materialItem').add('fabricPurchase');
    const first = { ...source, category: '辅料' as const, itemId: '61' };
    const next = { ...first, id: lotId, itemId: '62', purchaseHistory: [{ id: '73', orderNo: 'CG001', status: 'DRAFT', quantity: '3' }] };
    mocks.get.mockResolvedValueOnce({ data: { list: [first, next], total: 2 } });
    const { root, find } = await mount('warning');
    find('table').rowSelection.onChange([groupKey, lotId]);
    await settle();
    mocks.get.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: next }).mockImplementation(async (url, params) =>
      url.includes('materialAccessory') ? { data: {
        columns: [{ code: 'ext_210', label: '来源备注' }],
        rows: [first, next].map(row => ({ id: row.itemId, values: { ext_210: '辅料' + row.itemId } })),
      } } : referenced(params.ids)
    );
    await click(root, '预警转采购');
    await vi.waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/admin/pageFields/materialAccessory/references', { view: 'detail', ids: '61,62' }));
    await settle();
    const column = find('table').columns.find((c: { reference?: boolean }) => c.reference);
    expect([first, next].map(row => column.companyDisplay(row))).toEqual(['辅料61', '辅料62']);
    expect(find('table')['data-source']).toEqual([first, next]);
    find('table').onRowsChange([next]);
    await vi.waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/admin/pageFields/accessoryPurchase/references', { view: 'detail', ids: '73' }));
    expect(mocks.get.mock.calls.some(([url]) => /pageFields.(materialItem|fabricPurchase)/.test(url))).toBe(false);
  });

  it('采购单保存后重算额度和采购历史，额度用完仍保留打开的订单', async () => {
    const { root, find } = await select();
    const updated = { ...source, suggestedQuantity: '0', purchaseHistory: [{ ...source.purchaseHistory[0], orderNo: 'CG009' }] };
    mocks.get.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: updated });
    await click(root, '预警转采购');
    await vi.waitFor(() => expect(all(root).find(n => n.type === 'button' && content(n).trim() === '新建面料采购单')?.props.disabled).toBe(false));
    await click(root, '新建面料采购单');
    await click(root, '保存采购');
    await settle();
    expect(find('table')['data-source']).toEqual(updated.purchaseHistory);
    expect(content(root)).toContain('关闭采购');
    expect(content(root)).not.toContain('新建面料采购单');
    expect(mocks.get).toHaveBeenCalledTimes(3);
  });
  it('禁止勾选成品，打开采购后重新测算，额度用完只读历史', async () => {
    const { root, find } = await select();
    const choose = async (ids: string[]) => {
      find('table').rowSelection.onChange(ids);
      await settle();
      return all(root).find((n) => n.type === 'button' && content(n).trim() === '预警转采购')!.props.disabled;
    };
    expect(await choose([lotId])).toBe(true);
    expect(await choose([groupKey, lotId])).toBe(true);
    expect(await choose([groupKey])).toBe(false);
    mocks.get.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: { ...source, suggestedQuantity: '0' } });
    await click(root, '预警转采购');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/warning/purchases/' + groupKey);
    expect(find('table')['data-source']).toEqual(source.purchaseHistory);
    await vi.waitFor(() => expect(all(root).find((n) => content(n).trim() === '新建面料采购单' && n.type === 'button')?.props.disabled).toBe(false));
    await click(root, '新建面料采购单');
    expect(purchase.start).toHaveBeenCalledWith(source);
    await click(root, '关闭采购');
    expect(content(root)).not.toContain('新建面料采购单');
    expect(find('table')['data-source']).toEqual(source.purchaseHistory);
    expect(mocks.get).toHaveBeenCalledTimes(3);
  });
  it('同仓同物料按颜色规格合并，顺序不受勾选先后影响，保留动态字段操作', async () => {
    const first = { ...source, color: '蓝', spec: '60' };
    const next = { ...source, id: lotId, color: '蓝', spec: '70', purchaseHistory: [{ id: lotId, orderNo: 'CG002', status: 'DRAFT', quantity: '2' }] };
    mocks.get.mockResolvedValueOnce({ data: { list: [first, next], total: 2 } });
    const { root, find } = await mount('warning');
    find('table').rowSelection.onChange([lotId, groupKey]);
    await settle();
    mocks.get.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: next });
    await click(root, '预警转采购');
    expect(content(root)).toContain('合并 2 条预警');
    const grid = find('table');
    expect(grid['row-key']).toBe('id');
    expect(grid['data-source']).toEqual([first, next]);
    expect(grid.columns.map((column: { dataIndex: string }) => column.dataIndex)).toEqual([
      'itemCode', 'suggestedQuantity', 'unit', 'color', 'spec', 'available', 'lowerQuantity', 'upperQuantity',
      'transitQuantity', 'draftQuantity', 'balance', 'reserved',
    ]);
    expect(find('table', 1)['data-source']).toEqual(first.purchaseHistory);
    const row = () => grid['custom-row'](grid['data-source'][1], 1);
    row().onClick({ detail: 1 });
    await settle();
    expect(row()['aria-current']).toBe(true);
    expect(find('table', 1)['data-source']).toEqual(next.purchaseHistory);
    expect(content(root)).toContain('第 2 行');
    grid.onRowsChange([next, first]);
    await settle();
    expect(find('table', 1)['data-source']).toEqual(next.purchaseHistory);
    grid.onRowsChange([first]);
    await settle();
    expect(find('table', 1)['data-source']).toEqual(first.purchaseHistory);
    grid.onRowsChange([]);
    await settle();
    expect(all(root).some((entry) => entry.props['aria-label'] === '转单历史')).toBe(false);
    grid.onRowsChange([next]);
    await settle();
    expect(content(root)).toContain('当前显示 1 条，仍按全部 2 条合并');
    expect(find('table', 1)['data-source']).toEqual(next.purchaseHistory);
    expect(mocks.get).toHaveBeenCalledTimes(3);
    await vi.waitFor(() => expect(all(root).find((n) => content(n).trim() === '新建面料采购单' && n.type === 'button')?.props.disabled).toBe(false));
    await click(root, '新建面料采购单');
    expect(purchase.start).toHaveBeenCalledWith(first, [next]);
    const input = { warehouse: first.warehouseName, lines: [warningLine(first), warningLine(next)] };
    expect(input.lines.map((line) => [line.color, line.spec])).toEqual([['蓝', '60'], ['蓝', '70']]);
    await warningPurchaseApi.save(first, input, { params: { pageActions: '保存' } }, [next]);
    expect(purchase.post).toHaveBeenLastCalledWith('/admin/order/fabric-purchase/warnings/' + groupKey, input, {
      params: { pageActions: '保存', additionalIds: lotId },
    });
  });
  it('无须补货行被筛掉也不能部分开单，回车定位和重新测算保持原预警，条码和小数精度不丢失', async () => {
    const first = { ...source, materialBarcode: '00001', suggestedQuantity: '0', upperQuantity: undefined };
    const next = { ...source, id: lotId, materialBarcode: '00002', suggestedQuantity: '1E-8', purchaseHistory: [] };
    mocks.get.mockResolvedValueOnce({ data: { list: [first, next], total: 2 } });
    const { root, find } = await mount('warning');
    find('table').rowSelection.onChange([groupKey, lotId]);
    await settle();
    mocks.get.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: next });
    await click(root, '预警转采购');
    const grid = find('table');
    expect(grid['data-source'][1].materialBarcode).toBe('00002');
    const column = (field: string) => grid.columns.find((entry: { dataIndex: string }) => entry.dataIndex === field);
    expect(column('materialBarcode')).toBeDefined();
    expect(column('upperQuantity').headerValue(first)).toBe('—');
    expect(column('suggestedQuantity').headerValue(next)).toBe('0.00000001');
    expect(column('suggestedQuantity').headerCompare('0.09', '0.1')).toBe(-1);
    grid['custom-row'](grid['data-source'][1], 1).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    await settle();
    expect(find('table', 1)['data-source']).toEqual([]);
    grid.onRowsChange([next]);
    await settle();
    expect(content(root)).not.toContain('新建面料采购单');
    expect(find('alert').message).toContain('第 1 行无需补货');
    const updated = [{ id: lotId, orderNo: 'CG003', status: 'DRAFT', quantity: '0.00000001' }];
    mocks.get.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: { ...next, purchaseHistory: updated } });
    await click(root, '重新测算');
    expect(find('table', 1)['data-source']).toEqual(updated);
    expect(content(root)).toContain('第 2 行');
  });
  it('超过 50 条禁止合并，分批测算中任一行失败不展示部分额度', async () => {
    const rows = Array.from({ length: 51 }, (_, index) => ({ ...source, id: String(index + 1) }));
    mocks.get.mockResolvedValueOnce({ data: { list: rows, total: rows.length } });
    const { root, find } = await mount('warning');
    const choose = find('table').rowSelection.onChange;
    choose(rows.map((row) => row.id));
    await settle();
    expect(all(root).find((n) => n.type === 'button' && content(n).trim() === '预警转采购')?.props.disabled).toBe(true);
    choose(rows.slice(0, 50).map((row) => row.id));
    await settle();
    for (const entry of rows.slice(0, 5)) mocks.get.mockResolvedValueOnce({ data: entry });
    mocks.get.mockRejectedValueOnce(new Error('第 6 行测算失败'));
    await click(root, '预警转采购');
    expect(mocks.get).toHaveBeenCalledTimes(11);
    expect(find('alert').type).toBe('error');
    expect(find('table', 1)).toBeUndefined();
    expect(content(root)).not.toContain('新建面料采购单');
    for (const entry of rows.slice(0, 50)) mocks.get.mockResolvedValueOnce({ data: entry });
    await click(root, '重新测算');
    await vi.waitFor(() => expect(find('table')['data-source']).toHaveLength(50));
    expect(content(root)).toContain('合并 50 条预警');
  });
  it('测算响应新增无权规格时整批拒显，已打开的清单撤销历史查看权后立即关闭', async () => {
    const original = mocks.denied;
    mocks.denied = reactive(new Set(['fabricPurchaseLine.spec']));
    try {
      const next = { ...source, id: lotId };
      mocks.get.mockResolvedValueOnce({ data: { list: [source, next], total: 2 } });
      const { root, find } = await mount('warning');
      find('table').rowSelection.onChange([groupKey, lotId]);
      await settle();
      mocks.get.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: { ...next, spec: '70' } });
      await click(root, '预警转采购');
      expect(find('alert').type).toBe('error');
      expect(find('table', 1)).toBeUndefined();
      mocks.get.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: next });
      await click(root, '重新测算');
      expect(find('table')['data-source']).toEqual([source, next]);
      mocks.denied.add('stockWarning.purchaseHistory');
      await settle();
      expect(find('panel')).toBeUndefined();
      expect(content(root)).not.toContain('预警转采购');
    } finally {
      mocks.denied = original;
    }
  });
  it.each([
    'stock:warning:purchase',
    'stockWarning.suggestedQuantity',
    'stockWarning.purchaseHistory',
    'stockWarning.draftQuantity',
    'supplyInbound.unit',
  ])('撤销 %s 隐藏入口', async (key) => {
    mocks.denied.add(key);
    const { root } = await select();
    expect(content(root)).not.toContain('预警转采购');
  });
  it('缺少面料采购数量新增权限时仍可看历史，测算失败不显示上次数据', async () => {
    mocks.denied.add('fabricPurchaseLineCreate.quantity');
    const { root, find } = await select();
    mocks.get.mockResolvedValueOnce({ data: source }).mockRejectedValueOnce(new Error());
    await click(root, '预警转采购');
    expect(content(root)).not.toContain('新建面料采购单');
    expect(find('table')['data-source']).toEqual(source.purchaseHistory);
    await click(root, '重新测算');
    expect(find('table', 1)).toBeUndefined();
  });
  it('面辅料来源分开授权，预警主键和八位数量原样传递，完整保留采购动态字段与操作记录', async () => {
    const rights = { hasPermission: () => true, canViewField: () => true, canEditField: () => true };
    expect(canCreateWarning(rights, 'accessoryPurchase', source)).toBe(false);
    expect(canCreateWarning({ ...rights, canEditField: (_, key) => key !== 'warehouse' }, 'fabricPurchase', source)).toBe(false);
    const mapped = { ...source, color: 'NV', spec: '60', materialBarcode: 'BC01' };
    expect(warningLine(mapped)).toMatchObject({ color: 'NV', colorCode: 'NV', spec: '60' });
    expect(canCreateWarning({ ...rights, canEditField: (_, key) => key !== 'colorCode' }, 'fabricPurchase', mapped)).toBe(false);
    const small = { ...source, suggestedQuantity: '0.00000001' };
    expect(canCreateWarning(rights, 'fabricPurchase', small)).toBe(true);
    expect(warningLine(small)).toEqual({ itemId: lotId, itemCode: '0002', itemName: '测试面料', unitName: '米', quantity: '0.00000001' });
    const input = { warehouse: source.warehouseName, lines: [warningLine(small)], extensions: { note: '补货' } };
    const config = { params: { pageActions: '保存' } };
    await warningPurchaseApi.save(small, input, config);
    expect(purchase.post).toHaveBeenLastCalledWith('/admin/order/fabric-purchase/warnings/' + groupKey, input, config);
    await warningPurchaseApi.save({ ...source, category: '辅料' }, input);
    expect(purchase.post).toHaveBeenLastCalledWith('/admin/order/accessory-purchase/warnings/' + groupKey, input);
  });
});
describe('库存报表按仓库和字段授权', () => {
  it('成品使用真实仓库、货位及制单键，商品扩展沿用服务端授权值，下钻不会按分组键重新取商品', async () => {
    mocks.dynamic.add('basicWarehouse').add('basicLocation').add('mpsOrder').add('productItem');
    const row = { id: lotId, category: '成品', itemCode: '001', itemName: '成衣', warehouseName: '仓', warehouseId,
      binId: '92', binName: '库位', mpsId: '93', mpsNo: '制单一', extensions: { productItem_ext_3: '现有款号资料' } };
    mocks.get.mockImplementation(async (url: string, params: { ids?: string }) => {
      if (url.endsWith('/references')) return referenced(params.ids);
      if (url.endsWith('/events')) return { data: { list: [], total: 0 } };
      return { data: { list: [row], total: 1, extensionColumns: [{ key: 'productItem_ext_3', title: '款号档案' }] } };
    });
    const { root, find, detail } = await mount('finished');
    const refs = () => find('table').columns.filter((c: { reference?: boolean }) => c.reference);
    await vi.waitFor(() => expect(refs()).toHaveLength(3));
    expect(refs().map((c: { companyDisplay(r: object): string }) => c.companyDisplay(row))).toEqual(['备注' + warehouseId, '备注92', '备注93']);
    expect(find('table')['data-source'][0]).not.toHaveProperty('reference');
    await detail(0);
    await vi.waitFor(() => expect(content(root)).toContain('备注93'));
    expect(content(root)).toContain('现有款号资料');
    expect(mocks.get).toHaveBeenCalledWith('/admin/pageFields/basicLocation/references', { view: 'detail', ids: '92' });
    expect(mocks.get).toHaveBeenCalledWith('/admin/pageFields/basicWarehouse/references', { view: 'list', ids: warehouseId });
    expect(mocks.get.mock.calls.some(([url]) => url.includes('/productItem/references'))).toBe(false);
  });
  it.each(['stockSafety.number', 'stockWarning.lowerQuantity', 'stockWarning.category', ''])('预警单字段按原权限和真实单头键读取 %s', async denied => {
    mocks.dynamic.add('stockSafety');
    if (denied) mocks.denied.add(denied);
    const row = { id: groupKey, warehouseName: '仓', category: '面料', itemCode: '001', itemName: '面料', lowerQuantity: '3', safetyId: '50' };
    mocks.get.mockImplementation(async (url: string, params: { ids?: string }) => url.endsWith('/references')
      ? referenced(params.ids) : { data: { list: [row, { ...row, id: lotId, safetyId: undefined }], total: 2 } });
    const { find } = await mount('warning');
    const source = () => find('table').columns.find((c: { reference?: boolean }) => c.reference);
    await settle();
    if (denied) {
      expect(source()).toBeUndefined();
      expect(mocks.get.mock.calls.some(([url]) => url.endsWith('/references'))).toBe(false);
    } else {
      await vi.waitFor(() => expect(source()?.companyDisplay(row)).toBe('备注50'));
      expect(mocks.get).toHaveBeenCalledWith('/admin/pageFields/stockSafety/references', { view: 'list', ids: '50' });
      expect(source().companyDisplay({ ...row, safetyId: undefined })).toBe('—');
    }
  });
  it.each(['先读取列设置', '后读取列设置'])('成品库存%s时，档案和备注分批加载只读一次设置，撤权后不恢复隐藏数据', async (order) => {
    const key = 'productItem_ext_101';
    const saved = { data: JSON.stringify([
      { columnKey: key, showFlag: true, width: 222, sort: 0 },
      { columnKey: 'note_ext_2', showFlag: false, sort: 2 },
      { columnKey: 'itemCode', showFlag: false, sort: 3 },
    ]) };
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const page = { data: { ...data(lotId).data, extensionColumns: [{ key, title: '成品档案' }] } };
    if (order === '先读取列设置') {
      tableColumnApi.queryColumns.mockResolvedValue(saved);
      mocks.get.mockReturnValueOnce(pending.then(() => page));
    } else {
      tableColumnApi.queryColumns.mockReturnValue(pending.then(() => saved));
      mocks.get.mockResolvedValueOnce(page);
    }
    const { find } = await mount('finished');
    const notes = find('report-note').notes;
    notes.fields.value = [{ field: { code: 'ext_2', name: '说明', active: true, inList: true } }];
    await settle();
    finish();
    await settle();
    expect(find('table').columns[0]).toMatchObject({ dataIndex: key, width: 222 });
    for (const dataIndex of ['note_ext_2', 'itemCode']) {
      expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex }));
    }
    mocks.get.mockResolvedValueOnce(data(lotId));
    find('form').onFinish();
    await settle();
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: key }));
    mocks.get.mockResolvedValueOnce(page);
    find('form').onFinish();
    await settle();
    expect(find('table').columns[0]).toMatchObject({ dataIndex: key, width: 222 });
    find('column-modal').onChange([]);
    await settle();
    expect(find('table').columns).toContainEqual(expect.objectContaining({ dataIndex: 'note_ext_2', title: '备注 · 说明' }));
    expect(find('table').columns).toContainEqual(expect.objectContaining({ dataIndex: key, width: 168 }));
    mocks.denied.add('productItem.ext_101');
    mocks.get.mockResolvedValueOnce({ data: { ...page.data, extensionColumns: [...page.data.extensionColumns] } });
    find('form').onFinish();
    await settle();
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: key }));
    expect(tableColumnApi.queryColumns).toHaveBeenCalledTimes(1);
  });
  it('没有列设置读取权时只显示授权默认列，不读取个人设置', async () => {
    mocks.denied.add('support:tableColumn:query').add('stockFinished.balance');
    const { find } = await mount('finished');
    expect(tableColumnApi.queryColumns).not.toHaveBeenCalled();
    expect(find('table').columns).toContainEqual(expect.objectContaining({ dataIndex: 'itemCode' }));
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'balance' }));
  });
  it.each(['finished', 'summary', 'report', 'warning'] as const)('%s 报表只接收本来源授权列，数字零、排序及导出条件不丢失', async (kind) => {
    const key = 'productItem_ext_101';
    const unsearchable = 'productItem_ext_102';
    mocks.denied.add('productItem.ext_103');
    const extensionColumns = [key, unsearchable, 'productItem_ext_103', 'materialItem_ext_104'].map((name) => ({
      key: name, title: '档案列' + name, searchable: name !== unsearchable, numeric: true,
    }));
    const extensions = { [key]: '0', [unsearchable]: '2', productItem_ext_103: '隐藏', materialItem_ext_104: '其他档案', id: '伪造主键' };
    mocks.get.mockResolvedValue({ data: { extensionColumns, list: [{ id: lotId, category: '成品', itemCode: 'A', extensions }], total: 1 } });
    const { root, find } = await mount(kind);
    const table = find('table');
    expect(table.columns).toContainEqual(expect.objectContaining({ dataIndex: key, headerQuery: true }));
    expect(table.columns).toContainEqual(expect.objectContaining({ dataIndex: unsearchable, headerQuery: 'sort' }));
    expect(table.columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'productItem_ext_103' }));
    expect(table['data-source'][0]).toEqual({ id: lotId, category: '成品', itemCode: 'A', [key]: '0', [unsearchable]: '2' });
    const headers = { headerFilters: [{ field: key, value: '0' }], headerSort: { field: key, asc: true } };
    Object.assign(table.query, headers);
    table.onQueryChange();
    await settle();
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/exports', expect.objectContaining(headers));
    if (kind === 'finished') return;
    find('select')['onUpdate:value']('面料');
    find('select').onChange();
    await settle();
    expect(mocks.get.mock.calls.at(-1)?.[1]).not.toHaveProperty('headerSort');
    expect(mocks.get.mock.calls.at(-1)?.[1]).not.toHaveProperty('headerFilters');
  });
  it.each(kinds)('%s 表头条件重回第一页，翻页与导出共用已执行查询，重置清除表头', async (kind) => {
    const { root, find } = await mount(kind);
    find('pagination').onChange(2, 20);
    await settle();
    const table = find('table');
    expect(table.columns.every((column: { headerQuery: boolean }) => column.headerQuery === true)).toBe(true);
    const headers = {
      headerFilters: [{ field: 'itemCode', value: '0002' }],
      headerSort: { field: kind === 'report' ? 'closing' : 'available', asc: false },
    };
    Object.assign(table.query, headers);
    table.onQueryChange();
    await settle();
    const params = { ...headers, pageNum: 1, pageSize: 20 };
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/page', params);
    find('pagination').onChange(2, 20);
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/page', { ...params, pageNum: 2 });
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/exports', params);
    await click(root, '重置');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/page', { pageNum: 1, pageSize: 20 });
  });
  it('批次使用独立表头，隐藏条件列后清理条件，不影响上层汇总', async () => {
    const { root, find, detail } = await mount('summary');
    find('table').query.headerSort = { field: 'itemCode', asc: true };
    find('table').onQueryChange();
    await settle();
    await detail(0);
    const table = find('table', 1);
    expect(table.query.headerSort).toBeUndefined();
    table.query.headerFilters = [{ field: 'batch', value: '0200' }];
    table.onQueryChange();
    await settle();
    await click(root, '导出批次');
    expect(mocks.download).toHaveBeenLastCalledWith(
      '/admin/stock/summary/exports',
      expect.objectContaining({ groupKey, headerFilters: [{ field: 'batch', value: '0200' }] })
    );
    find('column-modal', 1).onChange([{ columnKey: 'batch', showFlag: false, sort: 1 }]);
    await settle();
    expect(mocks.get.mock.calls.at(-1)?.[1]).not.toHaveProperty('headerFilters');
    expect(find('table').query.headerSort).toEqual({ field: 'itemCode', asc: true });
  });
  it.each(kinds)('%s 查询与导出命名空间一致，技术键不作展示', async (kind) => {
    const api = stockReportApi(kind);
    const params = { warehouseId, pageNum: 1, pageSize: 20 };
    await api.warehouses('中心');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/options/warehouseId', { keyword: '中心' });
    await api.page(params);
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/page', params);
    await api.exportExcel(params);
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/exports', params);
    for (const level of ['main', 'lots', 'events'] as const) {
      const keys = columnsFor(kind, level, (k) => k !== 'itemName').map((col) => col.dataIndex);
      expect(keys).not.toContain('id');
      expect(keys).not.toContain('skuId');
      expect(keys).not.toContain('itemName');
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  it.each(['finished', 'summary', 'report'] as const)('%s 品牌和子款条件用于查询与导出，批次和流水下钻不展示规格 ID', async (kind) => {
    const fields = { brandName: '松野', subItemCode: '0003', subItemName: '印花' };
    const skuId = '9007199254740994123';
    mocks.get.mockResolvedValueOnce({ data: { list: [{ ...fields, id: kind === 'finished' ? lotId : groupKey, skuId, category: '成品' }], total: 1 } });
    const { find, root, detail } = await mount(kind);
    for (const key of Object.keys(fields)) expect(find('table').columns).toContainEqual(expect.objectContaining({ dataIndex: key }));
    await detail(0);
    for (const value of Object.values(fields)) expect(content(root)).toContain(value);
    expect(content(root)).not.toContain(skuId);
    find('panel').onClose();
    await settle();
    await click(root, '更多筛选');
    const fill = (label: string, value: string) =>
      all(root).find((n) => n.type === 'input' && n.props['aria-label'] === label)!.props['onUpdate:value'](value);
    fill('品牌', ' 松野 ');
    fill('子款号', '0003');
    fill('子款名', '印花');
    find('form').onFinish();
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/page', expect.objectContaining(fields));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/exports', expect.objectContaining(fields));
    if (kind === 'finished') return;
    find('select')['onUpdate:value']('面料');
    find('select').onChange();
    await settle();
    expect(mocks.get.mock.calls.at(-1)![1]).toEqual({ category: '面料', pageNum: 1, pageSize: expect.any(Number) });
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'brandName' }));
    find('select')['onUpdate:value']('成品');
    find('select').onChange();
    await settle();
    expect(mocks.get.mock.calls.at(-1)![1]).not.toHaveProperty('subItemCode');
  });
  it('只在预警下钻查看成品批次的品牌和子款，不按这些维度筛选预警总量', async () => {
    const fields = { brandName: '松野', subItemName: '印花', subItemCode: '0003' };
    expect(filterConditions('warning', fields, enabled)).toEqual({});
    const { root, find, detail } = await mount('warning');
    await click(root, '更多筛选');
    const labels = all(root).filter((n) => n.type === 'input').map((n) => n.props['aria-label']);
    expect(labels).toEqual(expect.arrayContaining(['颜色', '规格']));
    expect(labels.join()).not.toMatch(/品牌|子款/);
    await detail(0);
    for (const key of Object.keys(fields)) {
      expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: key }));
      expect(find('table', 1).columns).toContainEqual(expect.objectContaining({ dataIndex: key }));
    }
  });
  it('汇总、台账、来源任一授权不足，不可查看或筛选对应品牌子款', async () => {
    mocks.denied.add('stockSummary.subItemCode').add('stockFinished.subItemName').add('productBrand.name');
    const { find, root } = await mount('summary');
    await click(root, '更多筛选');
    for (const key of ['brandName', 'subItemCode', 'subItemName']) {
      expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: key }));
    }
    expect(all(root).filter((n) => n.type === 'input').map((n) => n.props['aria-label']).join()).not.toMatch(/品牌|子款/);
  });
  it.each(['product:barcode:query', 'productItem.skus', 'productItem.sizes', 'productBarcode.itemColorId'])(
    '缺少 %s 时仍可查历史批次，但所有货品规格维度不可见',
    async (permission) => {
      mocks.denied.add(permission);
      const { find } = await mount('finished');
      expect(find('table')['data-source'][0].id).toBe(lotId);
      expect(find('input')['aria-label']).not.toMatch(/品牌|子款/);
      for (const key of ['brandName', 'subItemCode', 'subItemName']) {
        expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: key }));
      }
    }
  );
  it('具有子款名称权限时不可推断子款号，受限 SKU 列不会由货号回填', async () => {
    mocks.denied.add('productBarcode.subItemCode');
    const { find } = await mount('summary');
    expect(find('input')['aria-label']).toContain('子款名');
    expect(find('input')['aria-label']).not.toContain('子款号');
    expect(find('table').columns).toContainEqual(expect.objectContaining({ dataIndex: 'subItemName' }));
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'subItemCode' }));
    const filter = { brandName: '松野', subItemCode: '003', subItemName: '印花' };
    expect(filterConditions('summary', filter, (key) => key === 'subItemName')).toEqual({ subItemName: '印花' });
  });
  it('收发存按过账时间，预警按安全规则颜色和物料规格过滤，可见范围外的条件不发往后端', () => {
    const input: ReportFilters = {
      keyword: '  蓝 ',
      warehouseId,
      ...period,
      po: 'PO1',
      color: '蓝',
      size: 'M',
      spec: '60',
      hideZero: true,
      category: '成品',
      warningStatus: '低于下限',
    };
    expect(filterConditions('warning', input, enabled)).toEqual({ keyword: '蓝', warehouseId, category: '成品', color: '蓝', warningStatus: '低于下限' });
    expect(filterConditions('warning', { ...input, category: '面料' }, enabled)).toMatchObject({ color: '蓝', spec: '60' });
    expect(filterConditions('report', input, (k) => ['warehouseName', 'eventTime', 'closing', 'batch'].includes(k))).toEqual({
      ...period,
      warehouseId,
      keyword: '蓝',
      hideZero: true,
    });
    expect(filterConditions('finished', input, (k) => ['color', 'size', 'category'].includes(k))).toEqual({ color: '蓝', size: 'M' });
    expect(filterConditions('summary', input, () => false)).toEqual({});
    expect(reportFields('summary', 'lots')).toEqual(expect.arrayContaining(['batch', 'lastInboundTime', 'lastOutboundTime', 'ageDays']));
    expect(reportFields('report', 'main')).not.toContain('balance');
    expect(reportFields('warning', 'lots')).not.toContain('upperQuantity');
  });
  it('截止秒贯穿收发存、批次、流水及导出；清空和换日回到整日', async () => {
    const { find, root, detail } = await mount('report');
    expect(find('time-picker').disabled).toBe(true);
    find('date-picker').onChange(null, period.dateEnd);
    await settle();
    expect(find('time-picker').disabled).toBe(false);
    const filter = { dateStart: period.dateEnd, dateEnd: period.dateEnd, endTime: '00:00:00' };
    find('time-picker').onChange(null, filter.endTime);
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/report/page', expect.objectContaining(filter));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/stock/report/exports', expect.objectContaining(filter));
    await detail(0);
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/report/page', expect.objectContaining({ groupKey, ...filter }));
    await detail(1);
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/report/events', expect.objectContaining({ lotId, ...filter }));
    await click(root, '导出流水');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/stock/report/exports', expect.objectContaining({ lotId, ...filter }));
    find('time-picker').onChange(null, '');
    await settle();
    expect(mocks.get.mock.lastCall?.[1]).not.toHaveProperty('endTime');
    find('time-picker').onChange(null, '16:30:00');
    await settle();
    find('range-picker').onChange(null, [period.dateStart, period.dateEnd]);
    await settle();
    expect(mocks.get.mock.lastCall?.[1]).not.toHaveProperty('endTime');
    expect(filterConditions('report', filter, (key) => key !== 'eventTime')).toEqual({});
    expect(filterConditions('summary', filter, enabled)).toEqual({});
  });
  it.each(['tool', 'consume'] as const)('%s 专账批次保留获准的原单文字，不增加独立列或导出参数', async (kind) => {
    const { root, find, detail } = await mount(kind);
    await detail(0);
    const title = kind === 'tool' ? '工具' : '易耗品';
    const actionName = title + '调出冲销';
    const movementSource = title + '调拨单 · 00012';
    const row = { id: '9007199254740993666', actionName, delta: '0.00000001', movementSource };
    mocks.get.mockResolvedValueOnce({ data: { list: [row, { ...row, id: '9007199254740993667', movementSource: ' ' }], total: 2 } });
    await detail(1);
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/events', expect.objectContaining({ lotId }));
    const table = find('table', 2);
    expect(table['data-source'][0]).toMatchObject(row);
    expect(table['data-source'][1]).not.toHaveProperty('movementSource');
    expect(table.columns.map((column: { dataIndex: string }) => column.dataIndex)).not.toContain('movementSource');
    await click(root, '导出流水');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/stock/' + kind + '/exports', expect.objectContaining({ lotId }));
    expect(mocks.download.mock.lastCall?.[1]).not.toHaveProperty('movementSource');
  });
  it('专账原单必须随本页授权与实际流水出现，不能由普通台账、失权列或无原单记录恢复', () => {
    const row = { id: lotId, actionName: '工具入库', delta: '1', movementSource: '工具入库单 · 00009' };
    expect(movementLabel('tool', 'events', enabled, row)).toBe(row.movementSource);
    for (const kind of ['summary', 'report', 'warning', 'finished'] as const) {
      expect(movementLabel(kind, 'events', enabled, row)).toBeUndefined();
    }
    for (const field of ['warehouseName', 'batch', 'itemCode', 'itemName', 'delta', 'actionName']) {
      expect(movementLabel('tool', 'events', (key) => key !== field, row)).toBeUndefined();
    }
    expect(movementLabel('tool', 'lots', enabled, row)).toBeUndefined();
    expect(movementLabel('tool', 'events', enabled, { ...row, actionName: undefined })).toBeUndefined();
    expect(movementLabel('tool', 'events', enabled, { ...row, delta: undefined })).toBeUndefined();
    expect(movementLabel('tool', 'events', enabled, { ...row, movementSource: undefined })).toBeUndefined();
  });
  it('流水页签按当前勾选批次打开，切换目标不复用旧批次，多选不发请求', async () => {
    const { root, find, detail } = await mount('summary');
    const other = '9007199254740993556';
    const row = data(lotId).data.list[0];
    mocks.get.mockResolvedValueOnce({ data: { list: [row, { ...row, id: other, batch: '0201' }], total: 2 } });
    await detail(0);
    const select = async (ids: string[]) => {
      find('table', 1).rowSelection.onChange(ids);
      await settle();
    };
    const events = async () => {
      find('tabs').onChange('events');
      await settle();
    };
    expect(find('tab-pane', 1).disabled).toBe(true);
    await select([lotId]);
    expect(find('tab-pane', 1).disabled).toBe(false);
    await events();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/summary/events', expect.objectContaining({ lotId }));
    await click(root, '返回批次明细');
    await select([lotId, other]);
    expect(find('tab-pane', 1).disabled).toBe(true);
    const calls = mocks.get.mock.calls.length;
    await events();
    expect(mocks.get).toHaveBeenCalledTimes(calls);
    await select([other]);
    await events();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/summary/events', expect.objectContaining({ lotId: other }));
  });
  it('仓库与期间条件沿用到分页、导出和批次，流水只能用批次主键', async () => {
    const { find, root, detail } = await mount('report');
    find('warehouse')['onUpdate:value'](warehouseId);
    find('input')['onUpdate:value']('0002');
    find('range-picker').onOpenChange(true);
    find('range-picker').onChange(null, [period.dateStart, period.dateEnd]);
    await settle();
    expect(find('range-picker').presets[0].value).toHaveLength(2);
    find('input')['onUpdate:value']('未查询');
    find('pagination').onChange(1, 20);
    await settle();
    find('pagination').onChange(2, 20);
    await settle();
    const filter = { ...period, warehouseId, keyword: '0002', pageNum: 2, pageSize: 20 };
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/report/page', filter);
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/stock/report/exports', { ...filter, pageNum: 1 });
    await detail(0);
    expect(mocks.get).toHaveBeenLastCalledWith(
      '/admin/stock/report/page',
      expect.objectContaining({ groupKey, warehouseId, ...period, keyword: '0002' })
    );
    expect(content(root)).toContain('0.00000011');
    await click(root, '导出批次');
    expect(mocks.download).toHaveBeenLastCalledWith(
      '/admin/stock/report/exports',
      expect.objectContaining({ groupKey, warehouseId, ...period, keyword: '0002' })
    );
    await detail(1);
    expect(content(root)).toContain('本批次');
    expect(content(root)).toContain('0.0000001');
    expect(content(root)).not.toContain('0.00000011');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/report/events', expect.objectContaining({ lotId, ...period }));
    await click(root, '导出流水');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/stock/report/exports', { lotId, ...period, pageNum: 1, pageSize: expect.any(Number) });
    await click(root, '返回批次明细');
    expect(find('table', 2)).toBeUndefined();
    await click(root, '重置');
    expect(find('panel')).toBeUndefined();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/report/page', { pageNum: 1, pageSize: 20 });
  });
  it('成品按批次直接看流水、不经分组，受限角色看不到无权列、导出与仓库选择', async () => {
    mocks.denied.add('stock:finished:export').add('stockFinished.warehouseName').add('stockFinished.available').add('stockFinished.delta');
    const { find, root, detail } = await mount('finished');
    expect(find('warehouse')).toBeUndefined();
    expect(content(root)).not.toContain('导出');
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'available' }));
    await detail(0);
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/finished/events', expect.objectContaining({ lotId }));
    expect(find('table', 1).columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'delta' }));
    expect(content(root)).not.toContain('10.00000000');
  });
  it('预警状态筛选，授权后可跳转设置', async () => {
    const { find, root } = await mount('warning');
    expect(mocks.get.mock.calls[0][1]).not.toHaveProperty('warningStatus');
    find('radio-group')['onUpdate:value']('全部');
    find('radio-group').onChange();
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/warning/page', expect.objectContaining({ warningStatus: '全部' }));
    await click(root, '安全库存设置');
    expect(mocks.navigate).toHaveBeenCalledWith('/business/stock/safety/list');
  });
  it('不展示未授权的预警条件和设置菜单', async () => {
    mocks.denied.add('stock:safety:query').add('stockWarning.warningStatus');
    const { find, root } = await mount('warning');
    expect(find('radio-group')).toBeUndefined();
    expect(content(root)).not.toContain('安全库存设置');
  });
  it('无模块查询权限不发请求', async () => {
    mocks.denied.add('stock:summary:query');
    const { find } = await mount('summary');
    expect(find('table')).toBeUndefined();
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it.each(['basic:warehouse:query', 'basicWarehouse.code', 'stockSafety.lines', 'stockSafety.warehouseId'])(
    '预警来源缺少 %s 时不发请求并提示出处',
    async (permission) => {
      mocks.denied.add(permission);
      const { find } = await mount('warning');
      expect(find('alert').message).toContain('申请');
      expect(mocks.get).not.toHaveBeenCalled();
    }
  );
  it.each(['stockSafety.upperQuantity', 'stockSafety.quantity', 'stockWarning.available', 'stockWarning.lowerQuantity'])(
    '缺少 %s 关闭预警状态筛选和显示，不隐式限定仅预警',
    async (permission) => {
      mocks.denied.add(permission);
      const { find } = await mount('warning');
      expect(find('radio-group')).toBeUndefined();
      expect(mocks.get).toHaveBeenLastCalledWith('/admin/stock/warning/page', expect.objectContaining({ warningStatus: '全部' }));
      expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'warningStatus' }));
    }
  );
  it('隐藏受限库位、库龄和占用衍生值，成品颜色跟随款号授权', async () => {
    mocks.denied.add('basicLocation.name').add('stockFinished.lastInboundTime').add('stockFinished.balance').add('productItem.colors');
    const { find } = await mount('finished');
    for (const dataIndex of ['binName', 'ageDays', 'reserved', 'color'])
      expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex }));
  });
  it('较早查询晚到不能覆盖最新结果，失败时清空列表，刷新恢复', async () => {
    const { root, find } = await mount('summary');
    let resolve!: (value: unknown) => void;
    mocks.get
      .mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        })
      )
      .mockResolvedValueOnce(data('new'));
    find('form').onFinish();
    await settle();
    find('form').onFinish();
    await settle();
    resolve(data('old'));
    await settle();
    expect(find('table')['data-source'][0].id).toBe('new');
    mocks.get.mockRejectedValueOnce(new Error());
    find('form').onFinish();
    await settle();
    expect(find('alert')).toBeDefined();
    expect(find('table')).toBeUndefined();
    const refresh = all(root).find(n => n.type === 'tooltip' && n.props.title === '刷新')!;
    await all(refresh).find(n => n.type === 'button')!.props.onClick();
    await settle();
    expect(find('table')['data-source'][0].id).toBe(groupKey);
  });
});
