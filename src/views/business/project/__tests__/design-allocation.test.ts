import { afterEach, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import DesignAllocation from '../components/design-allocation.vue';
import BidClosing from '../components/bid-closing.vue';

const transition = vi.hoisted(() => vi.fn());
const detail = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ current: 1 }));
const readReference = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: readReference }));
vi.mock('/@/api/business/project/project-api', () => ({ projectApi: () => ({ transition, detail }) }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('selector') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => session.current,
  isCurrentSession: (current: number) => current === session.current,
  readSaveFailure: (failure: { code?: number }) => failure,
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  Modal: { confirm: vi.fn() },
  message: { success: vi.fn(), warning: vi.fn() },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: sources,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: () => true,
    canEditField: (resource: string, field: string) => !denied.has(resource + '.' + field),
  }),
}));

const denied = reactive(new Set<string>());
const sources = new Set<string>();
let dispose: () => void;
afterEach(() => {
  dispose?.();
  denied.clear();
  sources.clear();
  session.current = 1;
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
    { id: one, itemName: '蓝衬衫', series: '秋款', designerId: '41', designerIdLabel: '甲', styleId: '61' },
    { id: two, itemName: '白衬衫', series: '秋款', designerId: '42', designerIdLabel: '乙', styleId: '61' },
    { id: three, itemName: '蓝外套', series: '冬款', designerId: '43', designerIdLabel: '丙', styleId: '62' },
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

it('保存分配后保留筛选和可见勾选，按最新版本继续分配并遵守最新状态', async () => {
  const { root, find, select, header, lines } = await mount();
  await select([one]);
  await click(root, '解除分配');
  header('itemName').onFilter('蓝');
  await settle();
  await select([three]);
  const saved = [{ id: one, itemName: '蓝衬衫' }, lines[1], lines[2]];
  transition.mockResolvedValueOnce(id).mockResolvedValueOnce(id);
  detail.mockResolvedValueOnce({ id, status: 'DRAFT', version: 7, lines: saved })
    .mockResolvedValueOnce({ id, status: 'PENDING', version: 8, lines: [saved[0], lines[1], { id: three, itemName: '蓝外套' }] });
  await click(root, '保存分配');
  expect(find('modal').open).toBe(true);
  expect(find('table').dataSource).toHaveLength(2);
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([three]);
  expect(all(root).find((el) => el.type === 'button' && content(el) === '保存分配')?.props.disabled).toBe(true);
  await click(root, '解除分配');
  await click(root, '保存分配');
  expect(transition.mock.calls[1][1]).toMatchObject({ id, version: 7 });
  expect(find('modal').open).toBe(true);
  expect(find('table')['row-selection']).toBeUndefined();
});

it('分配业务校验失败可以修改并再试，结果未知阻止重复写入', async () => {
  const { root, find, select } = await mount();
  await select([one]);
  await click(root, '解除分配');
  transition.mockRejectedValueOnce({ code: 30001 }).mockRejectedValueOnce({ code: 30004 });
  await click(root, '保存分配');
  expect(find('modal').open).toBe(true);
  const save = all(root).find((el) => el.type === 'button' && content(el) === '保存分配')!.props.onClick;
  await save();
  await settle();
  expect(find('alert').message).toContain('结果未知');
  await save();
  expect(transition).toHaveBeenCalledTimes(2);
});

const bid = {
  id, version: 2, status: 'AWARDED', passed: true, depositAmount: '1000',
  lines: [{ id: one, itemName: '衬衣', quantity: 10, passed: true, styleId: '61' }, { id: two, itemName: '裤装', quantity: 5, passed: false, styleId: '62' }],
};
async function mountClosing(action: string) {
  const root = node('root');
  const onReloadList = vi.fn();
  const app = renderer.createApp(BidClosing, { allowed: [action], targetId: id, onReloadList });
  for (const tag of ['space', 'button', 'input', 'input-number', 'alert', 'modal', 'row', 'col', 'form', 'form-item', 'date-picker', 'radio-group', 'radio'])
    app.component('a-' + tag, container(tag));
  app.component('a-table', antTable);
  const view = app.mount(root) as InstanceType<typeof BidClosing>;
  dispose = () => app.unmount();
  view.showModal(action, bid);
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type)!.props;
  const button = (name: string) => all(root).find((el) => el.type === 'button' && content(el).trim() === name)?.props;
  return { root, find, button, onReloadList };
}

it('中标合同原窗回填，二次保存只提交中标标段，写权撤销后旧回调也不能保存', async () => {
  const { root, find, button } = await mountClosing('contract');
  find('input')['onUpdate:value']('HT-1');
  find('date-picker')['onUpdate:value']('2027-01-01');
  find('input-number')['onUpdate:value']('12');
  const saved = { ...bid, version: 5, contractNo: 'HT-01', deliveryDate: '2027-01-01', lines: [{ ...bid.lines[0], orderPrice: '12.00' }, bid.lines[1]] };
  transition.mockResolvedValueOnce(id).mockResolvedValueOnce(id);
  detail.mockResolvedValueOnce(saved).mockResolvedValueOnce({ ...saved, contractNo: 'HT-02', version: 6 });
  await settle();
  await click(root, '登记中标合同');
  expect(find('modal').open).toBe(true);
  expect(find('input').value).toBe('HT-01');
  expect(button('登记中标合同')?.disabled).toBe(true);
  find('input')['onUpdate:value']('HT-02');
  await settle();
  await click(root, '登记中标合同');
  expect(transition.mock.calls[1]).toEqual(['contract', { id, version: 5, contractNo: 'HT-02', deliveryDate: '2027-01-01', lines: [{ id: one, orderPrice: '12.00' }] }]);
  const save = button('登记中标合同')!.onClick;
  find('input')['onUpdate:value']('HT-03');
  denied.add('project:bid:contract');
  await settle();
  await save();
  expect(transition).toHaveBeenCalledTimes(2);
});

it('保证金退回用凭据匹配回读记录，显式登记下一笔后才允许以最新版本追加', async () => {
  const { root, find, button, onReloadList } = await mountClosing('deposit');
  const entry = { amount: '68.00', returnDate: '2026-12-30', attachment: { id: '54', fileName: '首笔凭据' }, reversed: false, position: 1 };
  const saved = { ...bid, version: 8, depositReturns: [entry, { ...entry, attachment: { id: '61' }, position: 2 }], returnedAmount: '136' };
  transition.mockResolvedValueOnce(id).mockResolvedValueOnce(id);
  detail.mockResolvedValueOnce(saved).mockResolvedValueOnce({ ...saved, version: 9, depositReturns: [...saved.depositReturns, { ...entry, attachment: { id: '62' }, position: 3 }] });
  async function fill(fileId: string) {
    find('input-number')['onUpdate:value']('68');
    find('date-picker')['onUpdate:value'](entry.returnDate);
    find('upload').onChange([{ id: fileId }]);
    await settle();
  }
  await fill('54');
  const save = button('登记保证金退回')!.onClick;
  await Promise.all([save(), save()]);
  await settle();
  expect(find('modal').open).toBe(true);
  expect(find('upload')['default-file-list']).toEqual([entry.attachment]);
  expect(find('upload').disabled).toBe(true);
  expect(find('input-number').value).toBe('68.00');
  expect(button('登记保证金退回')).toBeUndefined();
  await save();
  expect(transition).toHaveBeenCalledTimes(1);
  await click(root, '登记下一笔');
  expect(find('input-number').value).toBeUndefined();
  await fill('54');
  expect(button('登记保证金退回')?.disabled).toBe(true);
  await fill('62');
  await click(root, '登记保证金退回');
  expect(transition.mock.calls[1]).toEqual(['deposit', { id, version: 8, amount: '68', returnDate: entry.returnDate, fileId: '62' }]);
  expect(onReloadList).toHaveBeenCalledTimes(2);
});

it('打开后切换登录会话不提交旧分配', async () => {
  const { root, select } = await mount();
  await select([one]);
  await click(root, '解除分配');
  session.current++;
  await click(root, '保存分配');
  expect(transition).not.toHaveBeenCalled();
});

function loadStyles() {
  sources.add('productItem');
  readReference.mockResolvedValue({
    data: { columns: [{ code: 'ext_process', label: '工艺' }], rows: [{ id: '61', values: { ext_process: '涂层' } }] },
  });
}

it('企划分配只按当前分组的真实款号去重取值，来源查询被撤销后旧列也不可读', async () => {
  loadStyles();
  const { root, find } = await mount();
  await settle();
  const path = '/admin/pageFields/productItem/references';
  expect(readReference).toHaveBeenCalledWith(path, { view: 'detail', ids: '61,62' });
  const tree = find('tree');
  tree.onSelect([tree['tree-data'][0].key]);
  await settle();
  await settle();
  expect(readReference).toHaveBeenLastCalledWith(path, { view: 'detail', ids: '61' });
  const column = find('table').columns.find((item: { reference?: boolean }) => item.reference);
  const row = find('table').dataSource[0];
  expect(column.companyDisplay(row)).toBe('涂层');
  denied.add('product:item:query');
  await settle();
  expect(column.companyDisplay(row)).toBe('—');
  expect(content(root)).not.toContain('涂层');
});

it('合同明细只读取中标标段的款号，不以项目主键或标段主键获取扩展', async () => {
  loadStyles();
  const { root } = await mountClosing('contract');
  await settle();
  expect(readReference).toHaveBeenCalledTimes(1);
  expect(readReference).toHaveBeenCalledWith('/admin/pageFields/productItem/references', { view: 'detail', ids: '61' });
  expect(content(root)).toContain('涂层');
});

it('保证金退回不加载中标款号资料', async () => {
  loadStyles();
  await mountClosing('deposit');
  await settle();
  expect(readReference).not.toHaveBeenCalled();
});
