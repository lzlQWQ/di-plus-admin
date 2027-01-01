import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actions, batchProgress, payload, transitions, useDispatchAccess } from '/@/constants/business/dispatch/dispatch-const';
import type { Dispatch } from '/@/api/business/dispatch/dispatch-model';

import { reactive, ssrContextKey } from 'vue';
import { node, renderer, settle } from '/@/test-utils/renderer';
import Form from '../form.vue';
import List from '../list.vue';

const blocked = reactive(new Set<string>());
const api = vi.hoisted(() => ({ page: vi.fn(), tickets: vi.fn(), detail: vi.fn(), warning: vi.fn(), active: true }));
vi.mock('/@/api/business/dispatch/dispatch-api', () => ({ dispatchApi: { page: api.page, detail: api.detail } }));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({}) }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: {}, ReloadOutlined: {}, SearchOutlined: {} }));
vi.mock('/@/components/framework/record-list', () => ({ useRecordList: () => ({ clear: vi.fn(), locate: vi.fn() }) }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'table' }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'operator' }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: 'tools' }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: 'filters' }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: 'settings' }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: 'pins' }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ filters: { value: {} }, schema: { value: undefined } }),
}));
vi.mock('/@/api/business/cutting/plan/plan-api', () => ({ cuttingApi: { tickets: api.tickets } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.active }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning }, Modal: {} }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: 'panel' }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'select' }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: 'inline' }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    dirty: { value: false }, problem: { value: '' }, ready: { value: true }, load: vi.fn(),
    design: { shown: () => true, schema: { value: undefined }, values: { value: {} } },
  }),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !blocked.has(key),
    canViewField: (r: string, k: string) => !blocked.has(r + '.' + k),
    canEditField: (r: string, k: string) => !blocked.has(r + '.' + k + ':edit'),
  }),
}));

const row: Dispatch = { id: '9007199254740999', version: 3, status: 'DRAFT', planQuantity: '20', employeeId: '9007199254740997', remark: '未完' };
describe('派工和交接', () => {
  it('交接只提交确认的字段，签收不重复提交班组或上次所选地点', () => {
    const draft = { receiverId: '71', receiveTeamId: '76', sendTeamId: '72', warehouseId: '73', locationId: '74' };
    const expected = { id: row.id, version: row.version };
    expect(payload(draft, { ...row, status: 'OFFLINE' }, 'handover', () => true)).toEqual({ ...expected, ...draft });
    expect(payload(draft, { ...row, status: 'PENDING', warehouseId: '75' }, 'receive', () => true)).toEqual(expected);
    expect(payload(draft, { ...row, status: 'PENDING' }, 'receive', () => true)).toEqual({ ...expected, warehouseId: '73', locationId: '74' });
  });

  it('没有附加权限时仍可办理普通交接，不能借同名列泄露班组或库位', () => {
    const access = useDispatchAccess();
    blocked.add('personnel:team:query');
    blocked.add('basic:warehouse:query');
    try {
      expect(access.allowed({ ...row, status: 'OFFLINE' }, 'handover')).toBe(true);
      expect(access.view('receiveTeamName')).toBe(false);
      expect(access.view('locationName')).toBe(false);
      const body = payload({ receiverId: '71', receiveTeamId: '72', warehouseId: '73' },
        { ...row, status: 'OFFLINE' }, 'handover', (key) => access.write(key));
      expect(body).toEqual({ id: row.id, version: row.version, receiverId: '71' });
    } finally {
      blocked.clear();
    }
  });

  it('两级审核、交接及冲销仅在合法前置状态出现', () => {
    expect(new Set(Object.values(transitions).flat())).toEqual(new Set(Object.keys(actions)));
    expect(transitions.DRAFT).not.toContain('online');
    expect(transitions.PENDING).toContain('receive');
    expect(transitions.RECEIVED).toEqual(['reverse']);
    expect(transitions.CANCELLED).toHaveLength(0);
  });
  it('只提交改变的授权字段，保留原员工字符串主键及明确清空', () => {
    expect(payload({ ...row, employeeId: '2', remark: '' }, row, undefined, (key) => key !== 'employeeId')).toEqual({
      id: row.id,
      version: 3,
      remark: null,
    });
    expect(payload({ ...row }, undefined, undefined, () => true)).toEqual({ employeeId: row.employeeId, planQuantity: '20', remark: '未完' });
  });
  it('交接和扫码不夹带计划字段', () => {
    const current = { ...row, receiverId: '3', scanCode: '00037', quantity: '7' };
    expect(payload(current, row, 'handover', () => true)).toEqual({ id: row.id, version: 3, receiverId: '3' });
    expect(payload(current, row, 'offline', () => true)).toEqual({ id: row.id, version: 3, scanCode: '00037', quantity: '7' });
  });
  it('缺少动作、来源或字段写入权均隐藏操作', () => {
    const auth = useDispatchAccess();
    const current: Dispatch = { ...row, status: 'OFFLINE' };
    expect(auth.allowed(current, 'handover')).toBe(true);
    for (const key of [
      'dispatch:job:handover',
      'dispatchJob.receiverId:edit',
      'personnelEmployee.name',
      'cuttingPlan.ticketNo',
      'mpsOrder.lines',
      'productionOrderLine.quantity',
      'productionOrder.adjustmentStatus',
      'product:item:query',
      'productItem.code',
      'dispatchJob.quantity',
    ]) {
      blocked.add(key);
      expect(auth.allowed(current, 'handover')).toBe(false);
      blocked.clear();
    }
    blocked.add('dispatchJobCreate.employeeId:edit');
    expect(auth.write('employeeId', true)).toBe(false);
    expect(auth.write('employeeId', false)).toBe(true);
    blocked.clear();
  });
  it('只提交本批签收件数，未填件数沿用全部签收', () => {
    const job = { ...row, quantity: '10.000000', receivedQuantity: '4.000000' };
    const batch = batchProgress(job, 'receive');
    expect(batch?.remaining).toBe('6');
    const draft = { ...job, receiptQuantity: '3', repairQuantity: '1' };
    expect(payload(draft, job, 'receive', (key) => key === 'quantity')).toEqual({ id: job.id, version: 3, receiptQuantity: '3' });
    expect(payload({}, job, 'receive', () => true)).toEqual({ id: job.id, version: 3 });
    expect(payload(draft, job, 'receive', () => false)).toEqual({ id: job.id, version: 3 });
    blocked.add('dispatchJob.quantity');
    expect(useDispatchAccess().allowed({ ...job, status: 'PENDING' }, 'reverse')).toBe(false);
    blocked.clear();
  });
  it('分批修复量与原返工数量共用权限，不夹带累计进度', () => {
    const job = { ...row, reworkQuantity: '8', repairedQuantity: '3' };
    expect(batchProgress(job, 'repair')?.remaining).toBe('5');
    expect(payload({ ...job, repairQuantity: '2' }, job, 'repair', (key) => key === 'reworkQuantity')).toEqual({
      id: job.id,
      version: 3,
      repairQuantity: '2',
    });
    blocked.add('dispatchJob.reworkQuantity');
    expect(useDispatchAccess().view('repairedQuantity')).toBe(false);
    blocked.clear();
  });
});

const ticket = { id: '9007199254741003', number: 'DEMO-A', quantity: '6', mpsId: '51', mpsLineId: '71', planId: '61', version: 1 };
interface State {
  showModal: (id?: string) => Promise<void>;
  findTickets: () => Promise<void>;
  pickTicket: (id: string) => void;
  ticketSearch: string;
  finding: boolean;
  searched: boolean;
  visible: boolean;
  tickets: (typeof ticket)[];
  draft: Record<string, string | undefined>;
  original?: Dispatch;
}
let dispose: (() => void) | undefined;
function mount() {
  const app = renderer.createApp({ ...Form, render: () => null }, { navigation: {} });
  app.provide(ssrContextKey, { modules: new Set() });
  const form = Reflect.get(app.mount(node('root')).$, 'setupState') as State;
  dispose = () => app.unmount();
  return form;
}
beforeEach(() => {
  api.active = true;
  blocked.clear();
  api.tickets.mockReset().mockResolvedValue({ data: [ticket] });
  api.detail.mockReset().mockResolvedValue({ data: { ...row, ticketId: ticket.id, processId: '91' } });
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
  vi.clearAllMocks();
});

it('扫码改号再改回，首轮结果不得回填或解除新一轮加载状态', async () => {
  let finish!: (data: unknown) => void;
  let current!: (data: unknown) => void;
  api.tickets.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockImplementationOnce(() => new Promise((resolve) => { current = resolve; }));
  const form = mount();
  await form.showModal();
  form.ticketSearch = ticket.number;
  const old = form.findTickets();
  form.ticketSearch = 'DEMO-B';
  form.ticketSearch = ticket.number;
  const latest = form.findTickets();
  expect(api.tickets).toHaveBeenCalledTimes(2);
  finish({ data: [ticket] });
  await old;
  expect(form.draft.ticketId).toBeUndefined();
  expect(form.finding).toBe(true);
  current({ data: [{ ...ticket, id: '111' }] });
  await latest;
  expect(form.draft.ticketId).toBe('111');
  expect(form.finding).toBe(false);
});

it('换票清空工序，旧点击或未列出的工票不能绑定', async () => {
  const form = mount();
  await form.showModal();
  form.ticketSearch = ticket.number;
  await form.findTickets();
  expect(form.draft.ticketId).toBe(ticket.id);
  form.draft.processId = '91';
  const old = form.pickTicket;
  form.ticketSearch = 'DEMO';
  expect(form.draft.processId).toBeUndefined();
  await form.findTickets();
  old(ticket.id);
  form.pickTicket('333');
  expect(form.draft.ticketId).toBeUndefined();
  form.pickTicket(ticket.id);
  expect(form.draft.ticketId).toBe(ticket.id);
});

it.each(['mpsOrder.productionId', 'productionOrderLine.quantity', 'product:item:queryFormalItem',
  'dispatchJob.ticketId', 'dispatchJobCreate.processId:edit', 'processOperation.name', 'personnelEmployee.name'])(
  '派工新增时撤回 %s 随即恢复，不重放在途候选或原草稿',
  async (permission) => {
    let finish!: (data: unknown) => void;
    api.tickets.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const form = mount();
    await form.showModal();
    form.draft.employeeId = '77';
    form.ticketSearch = ticket.number;
    const task = form.findTickets();
    blocked.add(permission);
    blocked.clear();
    finish({ data: [ticket] });
    await task;
    expect(form.visible).toBe(false);
    expect(form.tickets).toEqual([]);
    expect(form.draft).toEqual({});
    expect(form.ticketSearch).toBe('');
    expect(form.finding).toBe(false);
    expect(api.warning).not.toHaveBeenCalled();
  }
);

it('详情撤销员工或上游权后立即清空，恢复后按最新记录重新加载', async () => {
  const form = mount();
  await form.showModal(row.id);
  expect(form.original?.ticketId).toBe(ticket.id);
  expect(form.draft.processId).toBe('91');
  blocked.add('dispatchJob.employeeId');
  expect(form.original).toBeUndefined();
  expect(form.draft).toEqual({});
  blocked.clear();
  api.detail.mockResolvedValue({ data: { ...row, processId: '93' } });
  await form.showModal(row.id);
  expect(form.draft.processId).toBe('93');
  blocked.add('product:item:queryDesignItem');
  expect(form.visible).toBe(false);
  expect(form.original).toBeUndefined();
});

it('计划号不可见时仍可查工票，候选不携带裁剪计划主键', async () => {
  blocked.add('cuttingPlan.number');
  const form = mount();
  await form.showModal();
  form.ticketSearch = ticket.number;
  await form.findTickets();
  expect(form.draft.ticketId).toBe(ticket.id);
  expect(form.tickets[0].planId).toBeUndefined();
});

it('拒绝重复主键以及不含有效制单的异常工票', async () => {
  const form = mount();
  await form.showModal();
  form.ticketSearch = ticket.number;
  for (const data of [[ticket, ticket], [{ ...ticket, mpsId: '0' }], [{ ...ticket, id: '0003' }]]) {
    api.tickets.mockResolvedValueOnce({ data });
    await form.findTickets();
    expect(form.tickets).toEqual([]);
    expect(form.draft.ticketId).toBeUndefined();
    expect(form.searched).toBe(false);
  }
});

it('列表在途撤权后立即清除旧行，恢复或缩小款类后只认最近一次回包', async () => {
  let finish!: (response: unknown) => void;
  const result = (id: string) => ({ data: { list: [{ ...row, id }], total: 1 } });
  api.page.mockReset().mockResolvedValueOnce(result('11'))
    .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValueOnce(result('33')).mockResolvedValueOnce(result('44'));
  const app = renderer.createApp({ ...List, render: () => null });
  app.provide(ssrContextKey, { modules: new Set() });
  const list = Reflect.get(app.mount(node('root')).$, 'setupState') as { rows: Dispatch[]; total: number; refresh: () => Promise<void> };
  dispose = () => app.unmount();
  await settle();
  expect(list.rows[0].id).toBe('11');
  const old = list.refresh();
  blocked.add('productionOrderLine.quantity');
  expect(list.rows).toEqual([]);
  expect(list.total).toBe(0);
  await settle();
  expect(api.page).toHaveBeenCalledTimes(2);
  blocked.clear();
  await settle();
  expect(list.rows[0].id).toBe('33');
  finish(result('22'));
  await old;
  expect(list.rows[0].id).toBe('33');
  blocked.add('product:item:queryFormalItem');
  expect(list.rows).toEqual([]);
  await settle();
  expect(list.rows[0].id).toBe('44');
});
