import { createRenderer, ssrContextKey } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WageForm from '/@/views/business/sample/wage/form.vue';

const mock = vi.hoisted(() => ({ hidden: '', page: vi.fn(), detail: vi.fn(), batch: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: () => true,
    canViewField: (resource: string, key: string) => resource + '.' + key !== mock.hidden,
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
type State = {
  open: boolean;
  date: string;
  completed: string;
  rows: { kind: string; id: string; version: number; price: string; label: string }[];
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
  mock.hidden = '';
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
    mock.page.mockResolvedValueOnce({ data: { list: [{ id: '1', number: '旧记录', version: 1 }] } });
    const stale = form.search();
    form.open = false;
    form.showModal();
    await stale;
    expect(form.options).toEqual([]);
    mock.page.mockResolvedValueOnce({ data: { list: [{ id: '2', number: '新记录', version: 2 }] } });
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
