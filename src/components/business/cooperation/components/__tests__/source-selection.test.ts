import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import SourcePicker from '../source-picker.vue';

const api = vi.hoisted(() => ({ options: vi.fn(), append: vi.fn(), current: true }));
vi.mock('/@/api/business/cooperation/cooperation-api', () => ({
  cooperationApi: () => ({ options: api.options }), captions: { po: 'PO', available: '可用量' },
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('quantity') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { success: vi.fn(), warning: vi.fn(), info: vi.fn() },
  Modal: { confirm: vi.fn() },
}));
const TestTable = defineComponent({
  setup: (_, { attrs, slots }) => () => {
    const columns = attrs.columns as object[];
    return h('table', attrs, [
      ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
      ...(attrs.dataSource as object[]).map((record) => h('tr', columns.map((column) => h('td', slots.bodyCell?.({ column, record }))))),
    ]);
  },
});
let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.clearAllMocks();
});

const ids = ['9007199254740992', '9007199254740993'];
async function mount() {
  const root = node('root');
  api.current = true;
  api.options.mockResolvedValue({
    data: ids.map((value, n) => ({ value, label: '领料单', po: 'PO-' + n, available: n ? '8.01234567' : '9' })),
  });
  const app = renderer.createApp(SourcePicker, {
    kind: 'consume', title: '领料单', field: 'sourceLineId', source: '20',
    lines: [], previous: [], fields: ['po', 'available'], withLoss: true, onAppend: api.append,
  });
  app.component('a-table', TestTable);
  for (const tag of ['modal', 'space', 'input-search', 'alert', 'button']) app.component('a-' + tag, container(tag));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const find = (type: string, index = 0) => all(root).filter((item) => item.type === type)[index].props;
  const header = (field: string) => all(root).find((item) => item.type === 'header' && item.props.field === field)!.props;
  const select = () => find('table')['row-selection'];
  return { root, find, header, select };
}

describe('外协来源核对', () => {
  it('录入实耗和损耗不能代替勾选，明确勾选后才参与合计和带入', async () => {
    const { root, find, select } = await mount();
    find('quantity', 0)['onUpdate:value']('0');
    find('quantity', 1)['onUpdate:value']('2.675');
    await settle();
    expect(content(root)).toContain('带入所选（0）');
    expect(content(root)).not.toContain('损耗合计');
    select().onChange([ids[0]]);
    await settle();
    expect(content(root)).toContain('损耗合计 2.675');
    await click(root, '带入所选（1）');
    expect(api.append).toHaveBeenCalledWith([expect.objectContaining({ value: ids[0], take: '0', lossQuantity: '2.675' })]);
  });
  it('筛掉实耗异常行后仅合计并带入当前结果，下次显示时保留原录入值但不勾选', async () => {
    const { root, find, header, select } = await mount();
    select().onChange(ids);
    find('quantity', 0)['onUpdate:value']('11');
    find('quantity', 2)['onUpdate:value']('7');
    find('quantity', 3)['onUpdate:value']('1.01234567');
    await settle();
    expect(find('alert').message).toContain('实耗与损耗');
    header('po').onFilter('PO-1');
    await settle();
    expect(content(root)).toContain('实耗合计 7');
    expect(content(root)).toContain('损耗合计 1.01234567');
    select().onChange(ids);
    await settle();
    await click(root, '清除筛选与排序');
    expect(select().selectedRowKeys).toEqual([ids[1]]);
    expect(find('quantity', 0).value).toBe('11');
    await click(root, '带入所选（1）');
    expect(api.append).toHaveBeenCalledWith([expect.objectContaining({ value: ids[1], take: '7', lossQuantity: '1.01234567' })]);
  });

  it('按用量筛选，改量后离开结果的行不能提交，重新查询清空选择和表头筛选', async () => {
    const { root, find, header, select } = await mount();
    header('take').onFilter('9');
    await settle();
    select().onChange(ids);
    await settle();
    expect(select().selectedRowKeys).toEqual([ids[0]]);
    const old = find('quantity');
    old['onUpdate:value']('5');
    await settle();
    expect(select().selectedRowKeys).toEqual([]);
    old['onUpdate:value']('7');
    await find('input-search').onSearch();
    await settle();
    expect(find('table').dataSource).toHaveLength(2);
    old['onUpdate:value']('7');
    await settle();
    expect(find('quantity').value).toBe('9');
    expect(select().selectedRowKeys).toEqual([]);
    expect(content(root)).toContain('带入所选（0）');
    expect(api.append).not.toHaveBeenCalled();
  });

  it('排序不丢选中行，登录失效后不得带入', async () => {
    const { root, select, header } = await mount();
    select().onChange(ids);
    header('available').onSort();
    await settle();
    expect(select().selectedRowKeys).toEqual(ids);
    api.current = false;
    await click(root, '带入所选（2）');
    expect(api.append).not.toHaveBeenCalled();
  });
});
