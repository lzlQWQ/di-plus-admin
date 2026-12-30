import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ssrContextKey } from 'vue';
import { node, renderer } from '/@/test-utils/renderer';
import Form from '../form.vue';
import type { Item, Saved, Sheet } from '/@/api/business/workpay/sheet/sheet-model';

const api = vi.hoisted(() => ({
  save: vi.fn(), detail: vi.fn(), load: vi.fn(), success: vi.fn(), warning: vi.fn(), reload: vi.fn(),
  reset: vi.fn(), restore: vi.fn(), active: true, denied: new Set<string>(),
  adjust: vi.fn(),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: () => true,
    canEditField: () => true,
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { info: vi.fn(), warning: api.warning, success: api.success }, Modal: {} }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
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
vi.mock('/@/api/business/cutting/plan/plan-api', () => ({ cuttingApi: {} }));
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
interface State {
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
  dispose = () => app.unmount();
  return form;
}
beforeEach(() => {
  api.active = true;
  api.denied.clear();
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
