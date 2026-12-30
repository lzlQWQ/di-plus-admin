import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import type { Line } from '/@/api/business/cooperation/cooperation-api';
import { all, node, renderer, settle, click, container, content } from '/@/test-utils/renderer';
import PriceTemplate from '/@/components/business/cooperation/components/price-template.vue';
import { priceMatches } from '/@/components/business/cooperation/components/price-template';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), current: true }));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: () => true, canViewField: () => true }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('ant-design-vue', () => ({
  message: { loading: () => vi.fn() },
  theme: { useToken: () => ({ token: VueRuntime.ref({}) }) },
}));

const source = {
  id: '9007199254740997', number: 'WX-03', version: 3, status: 'APPROVED',
  factoryId: '9007199254740995', processId: '9007199254740993',
};
const target = { key: 'a', lineNo: 2, styleId: '9007199254740996', styleName: '款一', size: 'L', color: '红', price: '3' };
const targets = [target, { ...target, key: 'b', lineNo: 4, size: 'S' }, { ...target, key: 'c', lineNo: 6, size: 'M' }];
const line = { lineType: 'OUTPUT', styleId: target.styleId, color: target.color, size: target.size, price: '0.00' };
const detail = { ...source, lines: [line, { ...line, size: 'S', price: '4.25' }] };
const cleanups: (() => void)[] = [];
beforeEach(() => {
  api.current = true;
  api.getRequest.mockReset().mockResolvedValue({ data: { list: [source], total: 31 } });
});
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));

async function mount() {
  const apply = vi.fn();
  const close = vi.fn();
  const app = renderer.createApp(PriceTemplate, {
    targets, factoryId: source.factoryId, processId: source.processId, onApply: apply, onClose: close,
  });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['modal', 'space', 'button', 'alert', 'tag', 'input-search', 'pagination']) app.component('a-' + name, container(name));
  const root = node('root');
  const find = (name: string) => all(root).find((el) => el.type === name)!.props;
  const table = () => find('table');
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  async function preview() {
    table()['row-selection'].onChange([source.id]);
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: detail });
    await click(root, '核对工价');
  }
  return { root, table, find, preview, apply, close };
}

it('按款色码逐行匹配，排除用料、缺价和多价，精确比较小数和零工价', () => {
  const result = (lines: Line[]) => priceMatches([target], lines)[0];
  expect(result([{ ...line, lineType: 'BOM' }])).toMatchObject({ selectable: false, result: '未匹配款色码' });
  expect(result([line, { ...line, price: '' }])).toMatchObject({ selectable: false, result: '来源缺价' });
  expect(result([line, { ...line, price: '1' }, line])).toMatchObject({ selectable: false, result: '同款色码多价' });
  expect(result([{ ...line, price: '3.0000' }])).toMatchObject({ selectable: false, result: '工价相同' });
  expect(result([line, { ...line, price: '0E-8' }])).toMatchObject({ selectable: true, oldPrice: '3', newPrice: '0' });
  const large = { ...line, price: '123456789012345678.12345678' };
  expect(result([large])).toMatchObject({ selectable: true, newPrice: large.price });
  expect(result([large, { ...large, price: '123456789012345678.12345679' }])).toMatchObject({ selectable: false });
});

it('只加载同厂同工序已审来源，可按部分单号、表头、翻页查询和重置', async () => {
  const { find, table, root } = await mount();
  const criteria = { factoryId: source.factoryId, processId: source.processId, status: 'APPROVED' };
  const url = '/admin/cooperation/process/page';
  expect(api.getRequest).toHaveBeenCalledExactlyOnceWith(url, expect.objectContaining({ ...criteria, pageNum: 1 }));
  find('pagination').onChange(2, find('pagination')['page-size']);
  await settle();
  expect(api.getRequest).toHaveBeenLastCalledWith(url, expect.objectContaining({ ...criteria, pageNum: 2 }));
  find('input-search')['onUpdate:value'](' WX ');
  const headerSort = { field: 'date', asc: false };
  table().query.headerSort = headerSort;
  table().onQueryChange();
  await settle();
  expect(api.getRequest).toHaveBeenLastCalledWith(url, expect.objectContaining({ ...criteria, keyword: 'WX', pageNum: 1, headerSort }));
  await click(root, '重置');
  expect(api.getRequest).toHaveBeenLastCalledWith(url, expect.objectContaining({ ...criteria, keyword: undefined, headerSort: undefined }));
});

it('核对表禁用未匹配行，隐藏勾选自动取消，确认后只返回剩余工价补丁', async () => {
  const { root, table, preview, apply } = await mount();
  await preview();
  expect(api.getRequest).toHaveBeenLastCalledWith('/admin/cooperation/process/' + source.id);
  expect(apply).not.toHaveBeenCalled();
  const [first, second, missing] = table()['data-source'];
  expect(first).toMatchObject({ lineNo: 2, oldPrice: '3', newPrice: '0' });
  expect(second).toMatchObject({ lineNo: 4, oldPrice: '3', newPrice: '4.25' });
  expect(table()['row-selection'].getCheckboxProps(missing).disabled).toBe(true);
  expect(table()['row-selection'].selectedRowKeys).toEqual(['a', 'b']);
  table().onLocalRows([second, missing]);
  await settle();
  expect(table()['row-selection'].selectedRowKeys).toEqual(['b']);
  api.getRequest.mockResolvedValueOnce({ data: detail });
  await click(root, '确认套用（1）');
  expect(apply).toHaveBeenCalledExactlyOnceWith([{ key: 'b', price: '4.25' }]);
  expect(targets.map((row) => row.price)).toEqual(['3', '3', '3']);
});

it.each([
  { version: 5 }, { status: 'DRAFT' }, { factoryId: '90' }, { processId: '32' }, { lines: [{ ...line, price: '1' }] },
])('来源变更时二次校验拒绝改价 %o', async (change) => {
  const { root, preview, apply, find } = await mount();
  await preview();
  api.getRequest.mockResolvedValueOnce({ data: { ...detail, ...change } });
  await click(root, '确认套用（2）');
  expect(apply).not.toHaveBeenCalled();
  expect(find('alert').message).toContain('变化');
});

it.each(['取消', '会话失效'])('核对期间%s，迟到的来源详情不回写', async (reason) => {
  const { root, preview, apply, close } = await mount();
  await preview();
  let resolve!: (data: object) => void;
  api.getRequest.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  const pending = click(root, '确认套用（2）');
  await settle();
  const button = all(root).find((el) => el.type === 'button' && content(el).trim() === '确认套用（2）')!;
  expect(button.props.loading).toBe(true);
  if (reason === '取消') {
    await click(root, '取消');
    expect(close).toHaveBeenCalledOnce();
  } else api.current = false;
  resolve({ data: detail });
  await pending;
  expect(apply).not.toHaveBeenCalled();
});

it('无权重读时保留草稿，返回来源列表可重试', async () => {
  const { root, preview, apply, find } = await mount();
  await preview();
  api.getRequest.mockRejectedValueOnce(new Error('不可访问'));
  await click(root, '确认套用（2）');
  expect(find('alert').message).toContain('读取失败');
  expect(apply).not.toHaveBeenCalled();
  await click(root, '重选来源');
  expect(find('input-search')).toBeDefined();
});
