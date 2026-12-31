import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { h, nextTick, reactive, ssrContextKey } from 'vue';
import { node, renderer } from '/@/test-utils/renderer';
import Form from '../list.vue';
import LoanReturns from '../loan-returns.vue';
import type { DocumentRow, Kind } from '/@/api/business/sample/sample-api';

const api = vi.hoisted(() => ({
  save: vi.fn(), detail: vi.fn(), load: vi.fn(), success: vi.fn(), warning: vi.fn(), reload: vi.fn(),
  reset: vi.fn(), restore: vi.fn(), active: true, denied: new Set<string>(),
  update: vi.fn(), close: vi.fn(),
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
vi.mock('/@/lib/axios', () => ({ postRequest: api.save, putRequest: api.update, getRequest: api.detail, getDownload: vi.fn() }));
vi.mock('/@/components/framework/record-list', () => ({ useRecordList: () => ({ clear: vi.fn(), locate: vi.fn() }) }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'operator' }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: 'quick' }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: 'tools' }));
vi.mock('@ant-design/icons-vue', () => ({ DownOutlined: 'down-icon', PlusOutlined: 'plus-icon' }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'table' }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: 'cell' }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: 'settings' }));
vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  compareNumber: vi.fn(),
  useRowColumns: () => ({
    missing: vi.fn(), fields: () => [], prepare: vi.fn(), columns: () => [],
    patch: (key: string, draft: DocumentRow, _old: unknown, line: DocumentRow) => {
      if (key === 'returns' && draft.rowExtensions) line.rowExtensions = draft.rowExtensions;
    },
  }),
}));
vi.mock('../field.vue', () => ({ default: 'field' }));
vi.mock('../detail-section.vue', () => ({ default: 'detail-section' }));
vi.mock('/@/components/business/design/page-design', () => ({ fieldIssue: vi.fn() }));
vi.mock('../loan-pieces.vue', () => ({ default: 'loan-pieces' }));
vi.mock('../review-evidence.vue', () => ({ default: 'review-evidence' }));
vi.mock('../schedule-plan.vue', () => ({ default: 'schedule-plan' }));
vi.mock('../progress-track.vue', () => ({ default: 'progress-track' }));
vi.mock('../group-dispatch.vue', () => ({ default: 'group-dispatch' }));
vi.mock('../quote-materials.vue', () => ({ default: 'quote-materials' }));
vi.mock('../quote-transfer.vue', () => ({ default: 'quote-transfer' }));
vi.mock('../quote-pricing.vue', () => ({ default: 'quote-pricing' }));
vi.mock('../source-picker.vue', () => ({ default: 'source-picker' }));
vi.mock('../schedule-tasks.vue', () => ({ default: 'schedule-tasks' }));

const id = '9007199254740993113';
interface State {
  panel: { captureScroll: () => () => Promise<void>; resetChanges: () => void };
  dirty: boolean;
  editable: boolean;
  blocked: string;
  save: () => Promise<boolean>;
  open: boolean;
  draft: DocumentRow;
  tab: string;
  start: (row?: DocumentRow) => Promise<void>;
}
let dispose: (() => void) | undefined;
function mount(kind: Kind) {
  // 直接运行真实 setup，避免表格、选择器和弹层样式干扰保存与回读顺序。
  const app = renderer.createApp({ ...Form, render: () => null }, { kind, embedded: true, onClose: api.close });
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

const fixtures: Record<Kind, DocumentRow> = {
  quote: { styleId: '81', customerId: '4', lines: [{ materialId: '800', quantity: '1', price: '52' }] },
  order: { styleId: '81', customerId: '4', dueDate: '2027-02-01', sampleType: '首样', lines: [{ color: '蓝', size: 'L', quantity: '1' }] },
  schedule: { sourceId: '81', lines: [{ employeeId: '4', nodeId: '2', startDate: '2027-01-11', endDate: '2027-01-12', quantity: '1' }] },
  review: { sourceId: '81', employeeId: '4', result: '返修', lines: [{ part: '衣领', issue: '偏大' }] },
  loan: { sourceId: '81', employeeId: '4', dueDate: '2027-02-01', lines: [{ color: '蓝', size: 'L', quantity: '1' }] },
  progress: { sourceId: '81', lines: [{ nodeId: '2', employeeId: '4', quantity: '1', progress: '50' }] },
  capacity: { sourceId: '81', lines: [{ employeeId: '4', hours: '2.00', quantity: '1' }] },
  wage: { employeeId: '4', lines: [{ workName: '打样', quantity: '1', price: '25.10' }] },
};

it.each(['order', 'quote'] as const)('%s 失去全部款类范围时禁止建档和更新，不清空已保存的款号关系', async (kind) => {
  api.denied.add('product:item:queryFormalItem');
  api.denied.add('product:item:queryDesignItem');
  const form = mount(kind);
  await form.start();
  expect(form.open).toBe(false);
  api.detail.mockResolvedValueOnce({ data: { ...fixtures[kind], id, version: 5, status: 'DRAFT' } });
  await form.start({ id });
  expect(form.draft.styleId).toBe('81');
  expect(form.editable).toBe(false);
  await form.save();
  expect(api.save).not.toHaveBeenCalled();
  expect(api.update).not.toHaveBeenCalled();
});
it.each(Object.keys(fixtures) as Kind[])('%s 内嵌新建保存不关闭来源，保留备注页并按新版本修改同一单据', async (kind) => {
  const form = mount(kind);
  await form.start();
  Object.assign(form.draft, fixtures[kind]);
  form.tab = 'notes';
  const row = {
    ...fixtures[kind], date: '2027-01-05', id, version: 5, status: 'DRAFT', number: 'DEMO-52',
    lines: [{ ...fixtures[kind].lines![0], id: '9007199254740993199', rowExtensions: { task: ['0'] } }],
  };
  api.detail.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: { ...row, remark: '备注', status: 'APPROVED', version: 12 } });
  api.update.mockResolvedValueOnce({ data: id });
  await Promise.all([form.save(), form.save()]);
  expect(api.save).toHaveBeenCalledOnce();
  expect(api.close).not.toHaveBeenCalled();
  expect(form.open).toBe(true);
  expect(form.tab).toBe('notes');
  expect(form.draft).toEqual(row);
  expect(form.dirty).toBe(false);
  expect(api.load).toHaveBeenLastCalledWith(id, 5, false, undefined, undefined, true);
  expect(api.restore).toHaveBeenCalledOnce();
  await form.save();
  expect(api.update).not.toHaveBeenCalled();
  form.draft.remark = '备注';
  await form.save();
  expect(api.update).toHaveBeenCalledExactlyOnceWith('/admin/sample/' + kind, { id, version: 5, remark: '备注' }, undefined);
  expect(form.draft.version).toBe(12);
  expect(form.editable).toBe(false);
  expect(form.dirty).toBe(false);
});

it('嵌入保存已成功，回读失败时保留窗口和提示，不重发新建', async () => {
  const form = mount('quote');
  await form.start();
  Object.assign(form.draft, fixtures.quote);
  api.detail.mockRejectedValueOnce(new Error('offline'));
  expect(await form.save()).toBe(false);
  expect(form.open).toBe(true);
  expect(form.blocked).toContain('已保存');
  expect(form.editable).toBe(false);
  await form.save();
  expect(api.save).toHaveBeenCalledOnce();
});

it('保存回读延迟至会话切换后，不应用上一账号的资料', async () => {
  const form = mount('order');
  await form.start();
  Object.assign(form.draft, fixtures.order);
  api.detail.mockImplementationOnce(async () => {
    api.active = false;
    return { data: { id, version: 1, number: '迟到单据' } };
  });
  expect(await form.save()).toBe(false);
  expect(form.draft.number).toBeUndefined();
  expect(api.reset).not.toHaveBeenCalled();
});

const counted = { id: '11', quantity: '3', remainingQuantity: '3', color: '蓝', size: 'L' };
const labeled = { id: '92', quantity: '1', remainingQuantity: '1', color: '黑', size: 'M', pieceCode: '0001-B' };
interface ReturnForm {
  begin: () => void;
  submit: () => Promise<void>;
  continueReturn: () => void;
  scan: () => void;
  visible: boolean;
  entering: boolean;
  canContinue: boolean;
  receipt?: { total: string; verified: boolean };
  values: Record<string, string>;
  code: string;
  returnRows: DocumentRow[];
}
function mountReturns() {
  const props = reactive({
    record: { id, version: 7, status: 'APPROVED', lines: [counted, labeled] } as DocumentRow,
    partial: true, history: false, disabled: false, showReturned: true, onSaved: api.reload,
  });
  const subject = Object.assign({}, LoanReturns, { render: () => null });
  const app = renderer.createApp({ render: () => h(subject, props) });
  app.provide(ssrContextKey, { modules: new Set() });
  const form = Reflect.get(app.mount(node('root')).$.subTree.component!, 'setupState') as ReturnForm;
  dispose = () => app.unmount();
  form.begin();
  return { form, props };
}
it('分次归还保留扫码、手填和扩展的本次清单，按最新借单版本继续下一批，还清后只读', async () => {
  const { form, props } = mountReturns();
  form.values[counted.id] = '2';
  form.returnRows[0].rowExtensions = { result: ['完好'] };
  form.code = '0001-B';
  form.scan();
  await Promise.all([form.submit(), form.submit()]);
  expect(form.visible).toBe(true);
  expect(form.receipt?.total).toBe('3');
  expect(form.entering).toBe(false);
  expect(form.canContinue).toBe(false);
  expect(api.reload).toHaveBeenCalledOnce();
  expect(api.save).toHaveBeenCalledExactlyOnceWith('/admin/sample/loan/' + id + '/returns', {
    version: 7, lines: [
      { lineId: counted.id, quantity: '2', rowExtensions: { result: ['完好'] } },
      { lineId: labeled.id, quantity: '1', pieceCode: '0001-B' },
    ],
  });
  form.continueReturn();
  await form.submit();
  expect(api.save).toHaveBeenCalledOnce();
  const checked = { ...labeled, remainingQuantity: '0' };
  props.record = { ...props.record, version: 13, lines: [checked, { ...counted, remainingQuantity: '1' }] };
  await nextTick();
  expect(form.returnRows[1]).toMatchObject({ lineId: counted.id, remainingQuantity: '1', rowExtensions: { result: ['完好'] } });
  expect(form.canContinue).toBe(true);
  form.continueReturn();
  expect(form.visible).toBe(true);
  expect(form.values).toEqual({});
  expect(form.returnRows[1].rowExtensions).toBeUndefined();
  form.values[counted.id] = '1';
  await form.submit();
  expect(api.save).toHaveBeenLastCalledWith('/admin/sample/loan/' + id + '/returns', {
    version: 13, lines: [{ lineId: counted.id, quantity: '1' }],
  });
  props.record = { ...props.record, version: 14, status: 'RETURNED', lines: [checked, { ...counted, remainingQuantity: '0' }] };
  props.partial = false;
  await nextTick();
  expect(form.visible).toBe(true);
  expect(form.canContinue).toBe(false);
  expect(form.receipt?.total).toBe('1');
});
it('归还回执单号异常时保留清单，回读到新版本也不能再次登记，切换借单清空', async () => {
  const { form, props } = mountReturns();
  form.values[counted.id] = '1';
  api.save.mockResolvedValueOnce({ data: 'other' });
  await form.submit();
  props.record = { ...props.record, version: 13 };
  await nextTick();
  expect(form.visible).toBe(true);
  expect(form.receipt?.verified).toBe(false);
  expect(form.canContinue).toBe(false);
  form.continueReturn();
  await form.submit();
  expect(api.save).toHaveBeenCalledOnce();
  props.record = { ...props.record, id: 'other' };
  await nextTick();
  expect(form.visible).toBe(false);
  expect(form.receipt).toBeUndefined();
});
