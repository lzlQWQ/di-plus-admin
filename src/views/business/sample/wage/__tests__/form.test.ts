import { createRenderer, reactive, ssrContextKey } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WageForm from '/@/views/business/sample/wage/form.vue';

const denied = reactive(new Set<string>());
const mock = vi.hoisted(() => ({ hidden: '', page: vi.fn(), detail: vi.fn(), batch: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => resource + '.' + key !== mock.hidden && !denied.has(resource + '.' + key),
  }),
}));
vi.mock('/@/api/business/sample/sample-api', () => ({ sampleApi: () => mock }));
vi.mock('/@/api/business/product/pattern/pattern-api', () => ({ patternApi: () => mock }));
vi.mock('/@/lib/axios', () => ({ postRequest: mock.batch }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/constants/common-const', () => ({ PAGE_SIZE: 20 }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() } }));

// 运行真实的表单 setup，跳过不参与取价和检索的弹窗布局。
const renderer = createRenderer({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText() {},
  setElementText() {},
  patchProp() {},
  parentNode: () => null,
  nextSibling: () => null,
  insert() {},
  remove() {},
});
type Pattern = {
  id: string; version: number; itemId: string; approved: boolean; ieApproved: boolean; patternCode: string; revision: string;
};
type State = {
  available: { value: string }[];
  kind: 'progress' | 'capacity';
  styleId?: string;
  patterns: Pattern[];
  patternCode: string;
  choosing?: unknown;
  loading: boolean;
  setPattern: (entry: Pattern) => void;
  findPatterns: (page: number) => Promise<void>;
  remove: (id: string) => void;
  pick: (id: string) => void;
  open: boolean;
  date: string;
  completed: string;
  rows: { kind: string; id: string; version: number; price?: string; label: string; patternId?: string; patternVersion?: number }[];
  save: () => Promise<void>;
  canPrice: boolean;
  options: { value: string }[];
  showModal: () => void;
  search: () => Promise<void>;
  openPatterns: (entry: { kind: string; id: string }) => Promise<void>;
};
let unmount: () => void;
function mount() {
  const app = renderer.createApp({ ...WageForm, render: () => null });
  app.provide(ssrContextKey, { modules: new Set() });
  const instance = app.mount({});
  unmount = () => app.unmount();
  return Reflect.get(instance.$, 'setupState') as State;
}
afterEach(() => {
  unmount();
  denied.clear();
  mock.hidden = '';
  vi.resetAllMocks();
});

describe('批量计件取价入口', () => {
  it.each(['sampleOrder.status', 'sampleOrder.number', 'sampleOrder.styleId'])('缺少 %s 时不查询版单来源', async (field) => {
    mock.hidden = field;
    const form = mount();
    form.showModal();
    expect(form.canPrice).toBe(false);
    await form.openPatterns({ kind: 'progress', id: '1' });
    expect(mock.detail).not.toHaveBeenCalled();
  });

  it('重新打开后丢弃前一次弹窗的迟到结果，仅显示本次查询', async () => {
    const form = mount();
    form.showModal();
    expect(form.canPrice).toBe(true);
    mock.page.mockResolvedValueOnce({ data: { list: [{ id: '1', number: '旧记录', version: 1, status: 'APPROVED' }] } });
    const stale = form.search();
    form.open = false;
    form.showModal();
    await stale;
    expect(form.options).toEqual([]);
    mock.page.mockResolvedValueOnce({ data: { list: [{ id: '2', number: '新记录', version: 2, status: 'APPROVED' }] } });
    await form.search();
    expect(form.options.map((item) => item.value)).toEqual(['2']);
  });
});

it('批量工资草稿生成后保留来源，不能重复生成，明确重新打开后才清空', async () => {
  const form = mount();
  form.showModal();
  form.date = '2027-01-03';
  form.rows = [{ kind: 'progress', id: '47', label: '生产记录', version: 7, price: '2.00' }];
  mock.batch.mockResolvedValueOnce({ data: ['90071992547409933'] });
  await form.save();
  expect(form.completed).toContain('已生成 1 张');
  expect(form.open).toBe(true);
  expect(form.rows).toHaveLength(1);
  await form.save();
  expect(mock.batch).toHaveBeenCalledOnce();
  form.open = false;
  form.showModal();
  expect(form.completed).toBe('');
  expect(form.rows).toHaveLength(0);
});

const progress = { id: '9007199254740997', status: 'APPROVED', number: 'DEMO-P', version: 2, sourceId: '31' };
const order = { id: progress.sourceId, styleId: '42', status: 'APPROVED' };
const pattern = { id: '9007199254740998', itemId: order.styleId, version: 0, approved: true, ieApproved: true, patternCode: 'DEMO-M', revision: '1' };
async function chosen() {
  const form = mount();
  form.showModal();
  mock.page.mockResolvedValueOnce({ data: { list: [progress] } });
  await form.search();
  form.pick(progress.id);
  expect(form.rows).toHaveLength(1);
  return form;
}
function attachPattern(source = progress, original = order) {
  mock.detail.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: original });
}

it.each(['sample:order:query', 'system:user:query', 'systemUser.realName', 'sampleOrder.status', 'sample:wage:transfer'])(
  '缺少 %s 时不查生产候选',
  async (key) => {
    denied.add(key);
    const form = mount();
    form.showModal();
    await form.search();
    expect(form.open).toBe(false);
    expect(mock.page).not.toHaveBeenCalled();
  }
);

it('节点查询缺权时保留独立产能，不能按版取价', async () => {
  denied.add('support:dict:query');
  const form = mount();
  form.showModal();
  expect(form.kind).toBe('capacity');
  expect(form.available.map((item) => item.value)).toEqual(['capacity']);
  expect(form.canPrice).toBe(false);
});

it('查询只接纳当前来源已审且有效的原单，进度切换后拒绝旧候选点击和迟到响应', async () => {
  const form = mount();
  form.showModal();
  mock.page.mockResolvedValueOnce({ data: { list: [progress, { ...progress, id: '14', status: 'DRAFT' },
    { ...progress, id: '001' }, { ...progress, id: '15', version: -1 }, { ...progress, id: '16', number: ' ' }] } });
  await form.search();
  expect(form.options.map((item) => item.value)).toEqual([progress.id]);
  const oldPick = form.pick;
  let finish!: (result: unknown) => void;
  mock.page.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const old = form.search();
  form.kind = 'capacity';
  form.kind = 'progress';
  mock.page.mockResolvedValueOnce({ data: { list: [{ ...progress, version: 4 }] } });
  await form.search();
  finish({ data: { list: [progress] } });
  await old;
  oldPick(progress.id);
  expect(form.rows).toHaveLength(0);
  form.pick(progress.id);
  expect(form.rows[0].version).toBe(4);
});

it.each([
  { source: { ...progress, id: '11' }, original: order },
  { source: { ...progress, version: 3 }, original: order },
  { source: progress, original: { ...order, id: '32' } },
  { source: progress, original: { ...order, styleId: '0' } },
])('按版计价链路主键或版本变化时停止选版 $source.id $original.id', async ({ source, original }) => {
  const form = await chosen();
  attachPattern(source, original);
  await form.openPatterns(form.rows[0]);
  expect(form.patterns).toEqual([]);
  expect(form.choosing).toBeUndefined();
  expect(mock.page).toHaveBeenCalledOnce();
});

it('同款仅允许本轮已审核且工时通过的版次，提交只含原单和版次主键版本', async () => {
  const form = await chosen();
  attachPattern();
  mock.page.mockResolvedValueOnce({ data: { total: 5, list: [
    pattern, { ...pattern, id: '62', ieApproved: false }, { ...pattern, id: '63', itemId: '7' },
    { ...pattern, id: '64', approved: false }, { ...pattern, id: '65', version: -1 },
  ] } });
  await form.openPatterns(form.rows[0]);
  expect(form.patterns.map((item) => item.id)).toEqual([pattern.id, '62']);
  const previous = form.patterns[0];
  form.setPattern(form.patterns[1]);
  expect(form.rows[0].patternId).toBeUndefined();
  form.patternCode = 'DEMO';
  expect(form.patterns).toEqual([]);
  mock.page.mockResolvedValueOnce({ data: { total: 1, list: [{ ...pattern, version: 3 }] } });
  await form.findPatterns(1);
  form.setPattern(previous);
  expect(form.rows[0].patternId).toBeUndefined();
  form.setPattern(form.patterns[0]);
  expect(form.rows[0]).toMatchObject({ patternId: pattern.id, patternVersion: 3 });
  form.date = '2027-01-09';
  mock.batch.mockResolvedValueOnce({ data: ['82'] });
  await form.save();
  expect(mock.batch).toHaveBeenCalledWith('/admin/sample/wage/batches', {
    date: form.date,
    sources: [{ kind: 'progress', id: progress.id, version: 2, patternId: pattern.id, patternVersion: 3 }],
  });
});

it.each(['product:item:queryFormalItem', 'productPattern.price', 'sampleProgress.employeeId', 'support:dict:query'])(
  '在途撤销 %s 再恢复后清空版单、原单和计价草稿',
  async (key) => {
    const form = await chosen();
    attachPattern();
    let finish!: (response: unknown) => void;
    mock.page.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const task = form.openPatterns(form.rows[0]);
    await Promise.resolve();
    await Promise.resolve();
    expect(form.styleId).toBe(order.styleId);
    denied.add(key);
    denied.clear();
    finish({ data: { total: 1, list: [pattern] } });
    await task;
    expect(form.open).toBe(false);
    expect(form.styleId).toBeUndefined();
    expect(form.rows).toEqual([]);
    expect(form.patterns).toEqual([]);
    expect(form.loading).toBe(false);
    await form.save();
    expect(mock.batch).not.toHaveBeenCalled();
  }
);

it('手填工价须为正数，最多十位整数八位小数', async () => {
  const form = await chosen();
  form.date = '2027-01-09';
  for (const price of ['0', '0.000', '10000000000', '0.000000001', '-1']) {
    form.rows[0].price = price;
    await form.save();
    expect(mock.batch).not.toHaveBeenCalled();
  }
  form.rows[0].price = '0.00000001';
  mock.batch.mockResolvedValueOnce({ data: ['83'] });
  await form.save();
  expect(mock.batch).toHaveBeenCalledOnce();
});
