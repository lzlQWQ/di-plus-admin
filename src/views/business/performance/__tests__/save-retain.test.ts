import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ssrContextKey } from 'vue';
import { node, renderer } from '/@/test-utils/renderer';
import Form from '../form.vue';
import type { Mode, Row } from '/@/api/business/performance/performance-model';

const api = vi.hoisted(() => ({
  save: vi.fn(), detail: vi.fn(), load: vi.fn(), success: vi.fn(), warning: vi.fn(), reload: vi.fn(),
  reset: vi.fn(), restore: vi.fn(), active: true, denied: new Set<string>(),
  saveBatch: vi.fn(),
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
vi.mock('/@/api/business/performance/performance-api', () => ({ performanceApi: () => api }));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: 'section' }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: 'bool' }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'select' }));

const id = '9007199254740993113';
interface State {
  panel: { captureScroll: () => () => Promise<void>; resetChanges: () => void };
  dirty: boolean;
  editable: boolean;
  blocked: string;
  save: () => Promise<boolean>;
  visible: boolean;
  draft: Partial<Row>;
  completed: string;
  mode: Mode;
  extraEmployees: { key: number; id: string }[];
  showModal: (mode: Mode, row?: Row) => Promise<void>;
}
let dispose: (() => void) | undefined;
function mount() {
  // 直接运行真实 setup，避免表格、选择器和弹层样式干扰保存与回读顺序。
  const app = renderer.createApp({ ...Form, render: () => null }, { domain: 'account', onReloadList: api.reload });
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

const saved: Row = { id, status: 'DRAFT', version: 8, kind: 'BONUS', period: '2027-01', employeeId: '401', bonusTerm: 1 };

it('绩效新增回读后原位转修改，二次保存仅提交差异并服从已审核状态', async () => {
  const form = mount();
  await form.showModal('add');
  Object.assign(form.draft, { employeeId: '401', period: '2027-01' });
  api.detail.mockResolvedValueOnce({ data: saved }).mockResolvedValueOnce({ data: { ...saved, remark: '复核', status: 'APPROVED', version: 11 } });
  expect(await form.save()).toBe(true);
  expect(form.visible).toBe(true);
  expect(form.mode).toBe('update');
  expect(form.dirty).toBe(false);
  expect(api.load).toHaveBeenLastCalledWith(id, 8, false, saved, true, true);
  expect(api.restore).toHaveBeenCalledOnce();
  form.draft.remark = '复核';
  await form.save();
  expect(api.save).toHaveBeenLastCalledWith('update', { id, version: 8, remark: '复核' }, undefined);
  expect(form.visible).toBe(true);
  expect(form.editable).toBe(false);
  expect(api.reset).toHaveBeenCalledTimes(2);
  await form.save();
  expect(api.save).toHaveBeenCalledTimes(2);
});

it('批量奖励生成后原位显示结果，不将第一张当作整批的编辑对象', async () => {
  const form = mount();
  await form.showModal('batchAdd');
  Object.assign(form.draft, { employeeId: '401', period: '2027-01' });
  form.extraEmployees = [{ key: 1, id: '402' }];
  api.saveBatch.mockResolvedValueOnce({ data: [id, '9007199254740993116'] });
  await form.save();
  expect(form.visible).toBe(true);
  expect(form.dirty).toBe(false);
  expect(form.completed).toContain('2 张草稿');
  await form.save();
  expect(api.saveBatch).toHaveBeenCalledOnce();
  expect(api.detail).not.toHaveBeenCalled();
});

it('绩效生成已保存但回读失败时不再发起生成', async () => {
  const form = mount();
  await form.showModal('generate', { id: '321', version: 3 });
  Object.assign(form.draft, { employeeId: '401', classRate: '80' });
  api.detail.mockRejectedValueOnce(new Error('offline'));
  expect(await form.save()).toBe(false);
  expect(form.visible).toBe(true);
  expect(form.blocked).toContain('已保存');
  await form.save();
  expect(api.save).toHaveBeenCalledOnce();
});
