import { afterEach, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import DesignAllocation from '../components/design-allocation.vue';

const transition = vi.hoisted(() => vi.fn());
vi.mock('/@/api/business/project/project-api', () => ({ projectApi: () => ({ transition }) }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('selector') }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  Modal: { confirm: vi.fn() },
  message: { success: vi.fn(), warning: vi.fn() },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (key: string) => !denied.has(key),
    canViewField: () => true,
    canEditField: (resource: string, field: string) => !denied.has(resource + '.' + field),
  }),
}));

const denied = reactive(new Set<string>());
let dispose: () => void;
afterEach(() => {
  dispose?.();
  denied.clear();
  vi.clearAllMocks();
});

const antTable = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => {
      const cols = attrs.columns as { dataIndex: string }[];
      return h('table', attrs, [
        ...cols.flatMap((column) => slots.headerCell?.({ column }) ?? []),
        ...(attrs.dataSource as object[]).map((record) =>
          h('row', {}, cols.flatMap((column) => slots.bodyCell?.({ column, record }) ?? []))
        ),
      ]);
    };
  },
});

const id = '90071992547409921';
const one = '90071992547409922';
const two = '90071992547409923';
const three = '90071992547409924';
async function mount(status = 'DRAFT') {
  const root = node('root');
  const app = renderer.createApp(DesignAllocation);
  for (const tag of ['space', 'button', 'input', 'alert', 'modal', 'radio-group', 'radio-button', 'tree']) app.component('a-' + tag, container(tag));
  app.component('a-table', antTable);
  const view = app.mount(root) as InstanceType<typeof DesignAllocation>;
  dispose = () => app.unmount();
  const lines = [
    { id: one, itemName: '蓝衬衫', series: '秋款', designerId: '41', designerIdLabel: '甲' },
    { id: two, itemName: '白衬衫', series: '秋款', designerId: '42', designerIdLabel: '乙' },
    { id: three, itemName: '蓝外套', series: '冬款', designerId: '43', designerIdLabel: '丙' },
  ];
  view.showModal({ id, version: 2, status, lines });
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type)!.props;
  const header = (field: string) => all(root).find((el) => el.type === 'header' && el.props.field === field)!.props;
  const select = async (ids: string[]) => {
    find('table')['row-selection'].onChange(ids);
    await settle();
  };
  return { root, lines, find, select, header };
}

it('组内叠加表头时只解除筛选结果，排序及清空条件不重新勾回隐藏行', async () => {
  const { root, find, lines, select, header } = await mount();
  const tree = find('tree');
  tree.onSelect([tree['tree-data'][0].key]);
  await settle();
  await select([one, two, three]);
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([one, two]);
  header('itemName').onSort();
  await settle();
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([one, two]);
  header('itemName').onFilter('蓝');
  await settle();
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([one]);
  expect(find('table').dataSource).toHaveLength(1);
  await select([one, two, three]);
  await click(root, '解除分配');
  expect(lines[0].series).toBe('秋款');
  await click(root, '清除筛选与排序');
  expect(find('table').dataSource).toHaveLength(3);
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
  await click(root, '保存分配');
  expect(transition).toHaveBeenCalledWith('allocate', { id, version: 2, lines: [
    { id: one, series: undefined, designerId: undefined },
    { id: two, series: '秋款', designerId: '42' },
    { id: three, series: '冬款', designerId: '43' },
  ] });
});

it('按设计师筛选批量分配时只改匹配项，空集合不能解除，切换分组清空选择', async () => {
  const { root, find, select, header } = await mount();
  await select([one, two, three]);
  header('designerIdLabel').onFilter('不存在');
  await settle();
  const clear = all(root).find((el) => el.type === 'button' && content(el).trim() === '解除分配')!;
  expect(clear.props.disabled).toBe(true);
  await click(root, '清除筛选与排序');
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
  await select([three]);
  find('radio-group').onChange();
  await settle();
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
  find('input')['onUpdate:value']('新系列');
  find('selector')['onUpdate:value']('71');
  find('selector').onOptionChange('71', '丁');
  await select([one, two, three]);
  header('designerIdLabel').onFilter('乙');
  await settle();
  await click(root, '分配所选（1）');
  await click(root, '保存分配');
  expect(transition.mock.calls[0][1].lines).toEqual([
    { id: one, series: '秋款', designerId: '41' },
    { id: two, series: '新系列', designerId: '71' },
    { id: three, series: '冬款', designerId: '43' },
  ]);
});

it('已提交任务只读，草稿撤销分配权后禁止沿用旧勾选', async () => {
  const submitted = await mount('SUBMITTED');
  expect(submitted.find('table')['row-selection']).toBeUndefined();
  dispose();
  const { find, select } = await mount();
  await select([one]);
  const original = find('table')['row-selection'];
  denied.add('project:design:allocate');
  await settle();
  expect(find('table')['row-selection']).toBeUndefined();
  original.onChange([two]);
  denied.clear();
  await settle();
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
  expect(transition).not.toHaveBeenCalled();
});
