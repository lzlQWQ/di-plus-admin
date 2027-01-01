import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick, reactive, ssrContextKey } from 'vue';
import { node, renderer } from '/@/test-utils/renderer';
import { applyPageSettings, PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
import Form from '../form.vue';
import type { Item, Saved, Sheet } from '/@/api/business/workpay/sheet/sheet-model';

const api = vi.hoisted(() => ({
  save: vi.fn(), detail: vi.fn(), load: vi.fn(), success: vi.fn(), warning: vi.fn(), reload: vi.fn(),
  reset: vi.fn(), restore: vi.fn(), active: true, denied: new Set<string>(),
  adjust: vi.fn(), tickets: vi.fn(), payable: vi.fn(), reference: vi.fn(), resources: new Set<string>(),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true, dynamicResources: api.resources,
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: () => true,
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { info: vi.fn(), warning: api.warning, success: api.success }, Modal: {} }));
vi.mock('/@/lib/axios', async () => ({ ...await import('/@/test-utils/no-http'), getRequest: api.reference }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.active, readSaveFailure: (error: unknown) => error }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: 'panel' }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: 'inline-fields' }));
vi.mock('/@/components/business/design/value-rule', () => ({ mainViolation: vi.fn() }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    dirty: { value: false }, problem: { value: '' }, ready: { value: true }, patch: { value: {} },
    load: api.load, attach: (value: object) => value, validate: () => true,
    design: { shown: () => true, actionConfig: vi.fn(), schema: { value: undefined } },
  }),
}));
vi.mock('/@/api/business/workpay/sheet/sheet-api', () => ({ workpayApi: api }));
vi.mock('/@/api/business/workpay/hours/hours-api', () => ({ workHoursApi: { payable: api.payable } }));
vi.mock('/@/api/business/cutting/plan/plan-api', () => ({ cuttingApi: { tickets: api.tickets } }));
vi.mock('/@/api/business/quality/workshop/workshop-api', () => ({ workshopApi: {} }));
vi.mock('/@/api/business/dispatch/dispatch-api', () => ({ dispatchApi: {} }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'select' }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'table' }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: 'cell' }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: 'settings' }));
vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  compareNumber: vi.fn(),
  useRowColumns: () => ({ missing: vi.fn(), patch: vi.fn(), prepare: vi.fn(), columns: () => [] }),
}));

const id = '9007199254740993113';
type Choice = { value: string; label: string; revision: number; cuttingPlanId?: string };
interface State {
  rowAnchors: { changed: (keys: string[]) => void };
  sourceFields: { companyDisplay: (row: Item) => string }[];
  sourceNote: (id: string) => string | undefined;
  lookup: (row: Item, keyword?: string) => Promise<void>;
  moreTimed: (row: Item, event: Event) => void;
  choose: (row: Item, id: string, option: Choice) => void;
  chooseKind: (row: Item, kind: Item['kind']) => void;
  remove: (row: Item) => void;
  choices: Choice[];
  searching: boolean;
  kindOptions: { value: string }[];
  panel: { captureScroll: () => () => Promise<void>; resetChanges: () => void };
  dirty: boolean;
  editable: boolean;
  blocked: string;
  save: () => Promise<boolean>;
  open: boolean;
  draft: Sheet;
  collapsed: boolean;
  adjustment?: { itemId: string; price: string; reason: string };
  startAdjustment: (row: Item) => void;
  adjust: () => Promise<void>;
  showModal: (id?: string) => Promise<void>;
}
let dispose: (() => void) | undefined;
function mount() {
  // 直接运行真实 setup，避免表格、选择器和弹层样式干扰保存与回读顺序。
  const app = renderer.createApp({ ...Form, render: () => null }, { onReloadList: api.reload });
  app.provide(ssrContextKey, { modules: new Set() });
  const form = Reflect.get(app.mount(node('root')).$, 'setupState') as State;
  form.panel = { captureScroll: () => api.restore, resetChanges: api.reset };
  form.rowAnchors.changed(['sourceId']);
  dispose = () => app.unmount();
  return form;
}
beforeEach(() => {
  api.active = true;
  api.denied = reactive(new Set<string>());
  api.resources = reactive(new Set(['cuttingPlan']));
  api.reference.mockImplementation((_path, { ids = '' }) => ({ data: {
    columns: [{ code: 'ext_demo', label: '演示标记' }],
    rows: ids.split(',').filter(Boolean).map((id: string) => ({ id, values: { ext_demo: 'DEMO-' + id } })),
  } }));
  api.save.mockResolvedValue({ data: id });
});
afterEach(() => {
  dispose?.();
  vi.clearAllMocks();
});

const item = { id: '9007199254740993221', kind: 'TEMP' as const, processName: '锁边', price: '1.25', quantity: '6' };
const saved: Saved = { id, status: 'DRAFT', version: 7, month: '2027-01', employeeId: '44', number: 'GZ-001', items: [item], amount: '7.50' };

it('工资单新建后回填工票主键和金额，保持主数据收起，连续保存沿用新版本', async () => {
  const form = mount();
  await form.showModal();
  Object.assign(form.draft, { month: saved.month, employeeId: saved.employeeId, items: [{ ...item, id: undefined }] });
  form.collapsed = true;
  api.detail.mockResolvedValueOnce({ data: saved }).mockResolvedValueOnce({ data: { ...saved, remark: '复核', version: 18 } });
  await Promise.all([form.save(), form.save()]);
  expect(api.save).toHaveBeenCalledOnce();
  expect(form.open).toBe(true);
  expect(form.collapsed).toBe(true);
  expect(form.dirty).toBe(false);
  expect(form.draft).toEqual(saved);
  expect(api.load).toHaveBeenLastCalledWith(id, 7, false, saved, true, true);
  expect(api.restore).toHaveBeenCalledOnce();
  await form.save();
  expect(api.save).toHaveBeenCalledOnce();
  form.draft.remark = '复核';
  await form.save();
  expect(api.save).toHaveBeenLastCalledWith({ id, version: 7, remark: '复核', items: [{ id: item.id }] }, undefined);
  expect(form.draft.version).toBe(18);
  expect(form.dirty).toBe(false);
});

it('调价确认后内外窗口保持，调价原因清空，已过账不可继续调价', async () => {
  const form = mount();
  api.detail.mockResolvedValueOnce({ data: saved }).mockResolvedValueOnce({
    data: { ...saved, version: 10, status: 'POSTED', items: [{ ...item, price: '2.50' }], amount: '15.00' },
  });
  await form.showModal(id);
  form.startAdjustment(item);
  Object.assign(form.adjustment!, { price: '2.50', reason: '核准' });
  api.adjust.mockResolvedValueOnce({ data: id });
  await form.adjust();
  expect(form.open).toBe(true);
  expect(form.adjustment).toEqual({ itemId: item.id, price: '2.50', reason: '' });
  Object.assign(form.adjustment!, { price: '3.00', reason: '再调' });
  await form.adjust();
  expect(form.draft.amount).toBe('15.00');
  expect(form.editable).toBe(false);
  expect(api.adjust).toHaveBeenCalledExactlyOnceWith({ id, version: 7, itemId: item.id, reason: '核准', price: '2.50' });
});

it('连续调价按行主键重读，等值不重发，二次使用最新工资单版本', async () => {
  const form = mount();
  const updated = { ...saved, version: 21, items: [{ ...item, id: '121', price: '3.00' }, { ...item, price: '4.50' }] };
  api.detail.mockResolvedValueOnce({ data: saved }).mockResolvedValueOnce({ data: updated })
    .mockResolvedValueOnce({ data: { ...updated, version: 25, items: [{ ...item, price: '4.10' }] } });
  api.adjust.mockResolvedValue({ data: id });
  await form.showModal(id);
  form.startAdjustment(item);
  Object.assign(form.adjustment!, { price: '4.5', reason: '首次核准' });
  await form.adjust();
  expect(form.adjustment).toEqual({ itemId: item.id, price: '4.50', reason: '' });
  Object.assign(form.adjustment!, { price: '4.5000', reason: '二次核准' });
  await form.adjust();
  expect(api.adjust).toHaveBeenCalledOnce();
  form.adjustment!.price = '4.10';
  await form.adjust();
  expect(api.adjust).toHaveBeenLastCalledWith({ id, version: 21, itemId: item.id, price: '4.10', reason: '二次核准' });
  expect(form.draft.version).toBe(25);
  expect(form.adjustment?.reason).toBe('');
});

it('工资调用确认成功但返回错误单号时留窗锁定，不重复提交', async () => {
  const form = mount();
  api.detail.mockResolvedValueOnce({ data: saved }).mockResolvedValueOnce({ data: { ...saved, id: '987' } });
  await form.showModal(id);
  form.draft.remark = '复核';
  expect(await form.save()).toBe(false);
  expect(form.blocked).toContain('已保存');
  expect(form.open).toBe(true);
  expect(form.draft.id).toBe(id);
  await form.save();
  expect(api.save).toHaveBeenCalledOnce();
});

const tickets = [
  { id: '9007199254740993011', number: 'DEMO-A', quantity: '5', planId: '9007199254740993999' },
  { id: '9007199254740993012', number: 'DEMO-A', quantity: '7', planId: '9007199254740993998' },
];
const cutting = { ...item, kind: 'CUT' as const, sourceId: tickets[1].id, sourceNumber: tickets[1].number, cuttingPlanId: tickets[1].planId };
const payroll = { ...saved, items: [cutting] };
async function settle() {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
}
async function beginCut() {
  const form = mount();
  await form.showModal();
  const row = form.draft.items![0];
  form.chooseKind(row, 'CUT');
  return { form, row };
}
function defer<T>() {
  let resolve!: (data: T) => void;
  const promise = new Promise<T>((accept) => { resolve = accept; });
  return { resolve, promise };
}

it('计时工单滚动续页沿用首次页长，换词重查按新配置，末页和撤权后不再请求', async () => {
  const snapshot = { defaultSize: PAGE_SIZE, options: PAGE_SIZE_OPTIONS.map(Number) };
  const options = [5, 10];
  const rows = Array.from({ length: 6 }, (_, index) => ({
    id: String(index + 31), number: 'DEMO-' + index, workDate: '2027-01-08',
    hours: '2', price: '3', taskName: '点件', version: 0,
  }));
  const scroll = { target: { scrollTop: 92, clientHeight: 100, scrollHeight: 200 } } as unknown as Event;
  try {
    applyPageSettings({ defaultSize: 5, options });
    const form = mount();
    await form.showModal();
    Object.assign(form.draft, { month: saved.month, employeeId: saved.employeeId });
    await settle();
    const row = form.draft.items![0];
    form.chooseKind(row, 'TIMED');
    api.payable.mockResolvedValueOnce({ data: { total: 6, list: rows.slice(0, 5) } })
      .mockResolvedValueOnce({ data: { total: 6, list: rows.slice(5) } })
      .mockResolvedValueOnce({ data: { total: 11, list: rows.slice(0, 1) } });
    await form.lookup(row, '点件');
    expect(form.choices).toHaveLength(5);
    applyPageSettings({ defaultSize: 10, options });
    form.moreTimed(row, scroll);
    await settle();
    expect(form.choices.map((c) => c.value)).toEqual(rows.map((r) => r.id));
    form.moreTimed(row, scroll);
    expect(api.payable).toHaveBeenCalledTimes(2);
    await form.lookup(row, 'DEMO-0');
    api.denied.add('workpay:hours:pay');
    form.moreTimed(row, scroll);
    await settle();
    expect(api.payable.mock.calls.map(([q]) => [q.keyword, q.pageNum, q.pageSize]))
      .toEqual([['点件', 1, 5], ['点件', 2, 5], ['DEMO-0', 1, 10]]);
  } finally {
    applyPageSettings(snapshot);
    api.payable.mockReset();
  }
});

it('同号工票按各自父计划读取候选和明细，提交只带工票主键', async () => {
  const { form, row } = await beginCut();
  api.tickets.mockResolvedValueOnce({ data: tickets });
  await form.lookup(row, 'DEMO-A');
  await settle();
  expect(form.choices.map((c) => c.value)).toEqual(tickets.map((t) => t.id));
  for (const ticket of tickets) expect(form.sourceNote(ticket.id)).toContain('DEMO-' + ticket.planId);
  form.choose(row, tickets[1].id, { ...form.choices[1], cuttingPlanId: tickets[0].planId });
  await settle();
  expect(row).toMatchObject({ sourceId: tickets[1].id, cuttingPlanId: tickets[1].planId, quantity: '7' });
  expect(form.sourceFields[0].companyDisplay(row)).toBe('DEMO-' + tickets[1].planId);
  expect(api.reference).toHaveBeenLastCalledWith('/admin/pageFields/cuttingPlan/references', { ids: tickets[1].planId, view: 'detail' });
  for (const [, request] of api.reference.mock.calls) {
    expect(request.ids.split(',').every((id: string) => tickets.some((ticket) => ticket.planId === id))).toBe(true);
  }
  Object.assign(form.draft, { employeeId: saved.employeeId, month: saved.month });
  row.price = '1.25';
  api.detail.mockResolvedValueOnce({ data: payroll });
  expect(await form.save()).toBe(true);
  expect(api.save.mock.calls[0][0].items).toEqual([{ kind: 'CUT', sourceId: tickets[1].id, price: row.price }]);
  await settle();
  expect(form.sourceFields[0].companyDisplay(form.draft.items![0])).toBe('DEMO-' + tickets[1].planId);
});

it('切换来源再切回时拒绝旧候选、迟到的查询和已删除行的请求', async () => {
  const { form, row } = await beginCut();
  api.tickets.mockResolvedValueOnce({ data: tickets });
  await form.lookup(row);
  const prior = form.choices[0];
  form.choose(row, prior.value, prior);
  expect(row.cuttingPlanId).toBe(tickets[0].planId);
  const late = defer<{ data: typeof tickets }>();
  api.tickets.mockReturnValueOnce(late.promise);
  const waiting = form.lookup(row);
  form.chooseKind(row, 'DISPATCH');
  expect(row.cuttingPlanId).toBeUndefined();
  expect(row.sourceId).toBeUndefined();
  form.chooseKind(row, 'CUT');
  api.tickets.mockResolvedValueOnce({ data: [{ ...tickets[0], planId: tickets[1].planId }] });
  await form.lookup(row);
  late.resolve({ data: tickets });
  await waiting;
  form.choose(row, prior.value, prior);
  expect(row.sourceId).toBeUndefined();
  expect(form.choices).toHaveLength(1);
  expect(form.choices[0].cuttingPlanId).toBe(tickets[1].planId);
  const removed = defer<{ data: typeof tickets }>();
  api.tickets.mockReturnValueOnce(removed.promise);
  const pending = form.lookup(row);
  form.remove(row);
  removed.resolve({ data: tickets });
  await pending;
  expect(form.searching).toBe(false);
  expect(form.choices).toEqual([]);
  expect(form.draft.items).toEqual([]);
});

it.each(['cuttingPlan.number', 'cuttingPlan.ticketNo', 'cutting:plan:query', 'mps:order:query',
  'productionOrderLine.itemId', 'workpaySheet.sourceId'])('撤销 %s 时清空工资草稿和迟到的候选，恢复后只能重新读取', async (permission) => {
  const { form, row } = await beginCut();
  const late = defer<{ data: typeof tickets }>();
  api.tickets.mockReturnValueOnce(late.promise);
  const pending = form.lookup(row);
  api.denied.add(permission);
  expect(form.open).toBe(false);
  expect(form.draft).toEqual({});
  expect(form.sourceFields).toEqual([]);
  api.denied.delete(permission);
  late.resolve({ data: tickets });
  await pending;
  expect(form.choices).toEqual([]);
  expect(api.reference).not.toHaveBeenCalled();
  api.detail.mockResolvedValueOnce({ data: payroll });
  await form.showModal(id);
  await settle();
  expect(form.sourceFields[0].companyDisplay(form.draft.items![0])).toBe('DEMO-' + cutting.cuttingPlanId);
});

it('无计划号权仍可选工票，缺失或失效的计划主键不能借工票号补读', async () => {
  api.denied.add('cuttingPlan.number');
  const { form, row } = await beginCut();
  api.tickets.mockResolvedValueOnce({ data: tickets });
  await form.lookup(row);
  expect(form.choices[0].cuttingPlanId).toBeUndefined();
  form.choose(row, tickets[0].id, form.choices[0]);
  expect(row.sourceId).toBe(tickets[0].id);
  expect(row.cuttingPlanId).toBeUndefined();
  api.denied.clear();
  api.tickets.mockResolvedValueOnce({ data: [{ ...tickets[0], planId: '0' }] });
  await form.lookup(row);
  form.choose(row, tickets[0].id, form.choices[0]);
  await settle();
  expect(form.sourceFields).toEqual([]);
  expect(api.reference).not.toHaveBeenCalled();
});

it('个人隐藏原单列时丢弃未完成的选票，重显需重新查询，已填写工价不受影响', async () => {
  const { form, row } = await beginCut();
  row.price = '1.60';
  const late = defer<{ data: typeof tickets }>();
  api.tickets.mockReturnValueOnce(late.promise);
  const pending = form.lookup(row);
  form.rowAnchors.changed(['kind']);
  await form.lookup(row);
  expect(api.tickets).toHaveBeenCalledOnce();
  late.resolve({ data: tickets });
  await pending;
  form.rowAnchors.changed(['sourceId']);
  await settle();
  expect(form.choices).toEqual([]);
  expect(api.reference).not.toHaveBeenCalled();
  expect(row.price).toBe('1.60');
  api.tickets.mockResolvedValueOnce({ data: tickets });
  await form.lookup(row);
  await settle();
  expect(form.sourceNote(tickets[0].id)).toContain('DEMO-' + tickets[0].planId);
  form.rowAnchors.changed([]);
  expect(form.choices).toEqual([]);
  expect(form.sourceNote(tickets[0].id)).toBeUndefined();
});

it('读取工资详情期间撤掉计划字段，旧响应不能保留父键，恢复授权也不复活', async () => {
  const form = mount();
  const late = defer<{ data: Saved }>();
  api.detail.mockReturnValueOnce(late.promise);
  const pending = form.showModal(id);
  api.denied.add('cuttingPlan.number');
  api.denied.clear();
  late.resolve({ data: payroll });
  await pending;
  expect(form.open).toBe(false);
  expect(form.draft).toEqual({});
  api.denied.add('cuttingPlan.number');
  api.detail.mockResolvedValueOnce({ data: payroll });
  await form.showModal(id);
  expect(form.draft.items![0].cuttingPlanId).toBeUndefined();
  api.denied.clear();
  await settle();
  expect(form.sourceFields).toEqual([]);
  expect(api.reference).not.toHaveBeenCalled();
});

it.each([
  'order:productionorder:query', 'product:item:query', 'product:item:queryFormalItem', 'productItem.code',
  'mpsOrder.productionId', 'mpsOrder.number', 'mpsOrder.status', 'mpsOrder.lines', 'mpsOrder.productionLineId',
  'mpsOrder.quantity', 'productionOrder.adjustmentStatus', 'productionOrderLine.itemId', 'productionOrderLine.quantity',
])('没有计划扩展和编号权时，撤 %s 也须清草稿、禁查票，恢复后可重选', async (permission) => {
  api.resources.clear();
  api.denied.add('cuttingPlan.number');
  api.denied.add('product:item:queryDesignItem');
  const { form, row } = await beginCut();
  expect(form.kindOptions.some((k) => k.value === 'CUT')).toBe(true);
  api.tickets.mockResolvedValueOnce({ data: tickets });
  await form.lookup(row);
  form.choose(row, tickets[0].id, form.choices[0]);
  expect(row.sourceId).toBe(tickets[0].id);
  expect(row.cuttingPlanId).toBeUndefined();
  api.denied.add(permission);
  expect(form.open).toBe(false);
  expect(form.draft).toEqual({});
  await form.showModal();
  expect(form.kindOptions.some((k) => k.value === 'CUT')).toBe(false);
  const next = form.draft.items![0];
  form.chooseKind(next, 'CUT');
  await form.lookup(next);
  expect(api.tickets).toHaveBeenCalledOnce();
  api.denied.delete(permission);
  expect(form.kindOptions.some((k) => k.value === 'CUT')).toBe(true);
  expect(next.sourceId).toBeUndefined();
  api.tickets.mockResolvedValueOnce({ data: tickets });
  await form.lookup(next);
  expect(api.tickets).toHaveBeenCalledTimes(2);
  expect(api.reference).not.toHaveBeenCalled();
});

it('双阶段收窄时旧票不可沿用，不影响独立手填草稿', async () => {
  api.resources.clear();
  const { form, row } = await beginCut();
  const late = defer<{ data: typeof tickets }>();
  api.tickets.mockReturnValueOnce(late.promise);
  const pending = form.lookup(row);
  api.denied.add('product:item:queryFormalItem');
  expect(form.open).toBe(false);
  late.resolve({ data: tickets });
  await pending;
  expect(form.choices).toEqual([]);
  await form.showModal();
  expect(form.kindOptions.some((k) => k.value === 'CUT')).toBe(true);
  Object.assign(form.draft.items![0], item);
  api.denied.add('product:item:queryDesignItem');
  expect(form.open).toBe(true);
  expect(form.draft.items![0].processName).toBe(item.processName);
  expect(form.kindOptions.some((k) => k.value === 'CUT')).toBe(false);
});
