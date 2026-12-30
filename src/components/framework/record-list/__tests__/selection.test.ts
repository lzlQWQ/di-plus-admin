import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, effectScope, h, ref, shallowRef, type VNode } from 'vue';
import useSelection from 'ant-design-vue/lib/table/hooks/useSelection';
import useLazyKVMap from 'ant-design-vue/lib/table/hooks/useLazyKVMap';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { useDetailPage } from '/@/components/business/design/detail-page';
import { useRecordList, type RecordTableHandle } from '../index';
import RecordTable from '../record-table.vue';

vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));

interface Row {
  id: string;
  name: string;
  children?: Row[];
}
const first = { id: '9090909090909090901', name: '2 棉' };
const second = { id: '9090909090909090902', name: '3 棉' };
const third = { id: '9090909090909090903', name: '1 麻' };
const click = { detail: 1 } as MouseEvent;
let unmount: () => void;
afterEach(() => unmount?.());

function mount(data: Row[] = [first, second, third], usePageRows = false) {
  const root = node('root');
  const source = shallowRef(data);
  const page = ref<{ current: number; pageSize: number }>();
  const query = ref<{ headerFilters?: { field: string; value: string }[] }>();
  const copies = ref(1);
  const enabled = ref(true);
  const pageRows = shallowRef<Row[]>([]);
  const list = useRecordList(() => usePageRows ? pageRows.value : source.value);
  const checked = ref<string[]>([]);
  const detail = useDetailPage(source, checked, (row) => row.id);
  const table = detail.detailTable;
  const columns = shallowRef([{ dataIndex: 'name', title: '材料' }]);
  const tableId = ref<number>();
  const pinLeading = ref<string[]>();
  const matches = shallowRef<Row[]>();
  const total = ref<number>();
  const app = renderer.createApp({
    render: () =>
      h('div', Array.from({ length: copies.value }, (_, i) =>
        h(RecordTable, {
          key: i,
          ref: i ? undefined : table,
          ...(enabled.value ? list.table : {}),
          columns: columns.value,
          pinLeading: pinLeading.value,
          tableId: tableId.value,
          dataSource: source.value,
          localPage: page.value,
          query: query.value,
          onLocalRows: (items: Row[]) => { matches.value = items; detail.syncRows(items); },
          onLocalTotal: (count: number) => { total.value = count; },
          onRowsChange: (items: Row[]) => { pageRows.value = items; },
        })
      )),
  });
  app.config.globalProperties.$privilege = () => true;
  app.component('a-button', container('button'));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () =>
      h('table', attrs, (attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? [])),
  }));
  app.mount(root);
  unmount = () => app.unmount();
  const header = (i = 0) => all(root).filter((item) => item.type === 'header')[i].props;
  const grid = () => all(root).find((item) => item.type === 'table')!.props;
  const displayed = () => grid().dataSource as Row[];
  const operator = () => all(root).find((item) => item.type === 'operator')?.props;
  const setVisible = async (showFlag: boolean) => {
    await vi.waitFor(() => expect(operator()).toBeDefined());
    operator()!.onPreferences([{ columnKey: 'name', sort: 1, showFlag }]);
    await settle();
  };
  const filter = async (value: string, i = 0) => {
    header(i).onFilter(value);
    await settle();
  };
  return { source, page, query, copies, enabled, list, header, displayed, filter, reset: () => table.value!.reset(),
    root, table, columns, tableId, matches, total, pageRows, grid, operator, setVisible, detail, checked, pinLeading };
}

it('宽表按个人可见顺序和实际拖动后的列宽固定首列，保留原筛选和勾选', async () => {
  const { root, grid, columns, pinLeading, header, filter, list, displayed } = mount();
  const target = all(root).find((el) => el.type === 'table')!;
  Object.assign(target, { closest: () => null });
  let measure!: (width: number) => void;
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: (entries: object[]) => void) {
      measure = (width) => callback([{ contentRect: { width } }]);
    }
    observe = vi.fn();
    disconnect = disconnect;
  });
  try {
    const label = { dataIndex: 'name', title: '材料' };
    const price = { dataIndex: 'price', title: '价格' };
    columns.value = [label, price];
    pinLeading.value = ['name'];
    await settle();
    measure(560);
    await settle();
    expect(grid().columns[0].fixed).toBe('left');
    expect(grid().columns).toHaveLength(2);
    await filter('棉');
    list.table.rowSelection.onChange([first.id]);
    header().onResize(550);
    await settle();
    expect(grid().columns[0].fixed).toBeUndefined();
    header().onResize();
    await settle();
    expect(grid().columns[0].fixed).toBe('left');
    expect(displayed()).toEqual([first, second]);
    expect(list.selected).toEqual([first]);
    columns.value = [price, label];
    await settle();
    expect(grid().columns.every((column: { fixed?: string }) => !column.fixed)).toBe(true);
    columns.value = [price];
    await settle();
    expect(grid().columns.map((column: { dataIndex: string }) => column.dataIndex)).toEqual(['price']);
    pinLeading.value = undefined;
    await settle();
    expect(disconnect).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});

// Ant 的默认实现会先对本页数据执行键查找。直接在替身上调用 onChange 无法复现页外选择丢失。
function toggleAntCheckbox(props: Record<string, unknown>, selectAll = false) {
  const scope = effectScope();
  try {
    scope.run(() => {
      const data = shallowRef(props.dataSource as Row[]);
      const getRowKey = shallowRef((row: Row) => row.id);
      const childrenColumnName = ref('children');
      const [getRecordByKey] = useLazyKVMap<Row>(data, childrenColumnName, getRowKey);
      const [transform] = useSelection<Row>(shallowRef(props.rowSelection as ReturnType<typeof useRecordList<Row>>['table']['rowSelection']), {
        prefixCls: ref('ant-table'), data, pageData: data, getRowKey, getRecordByKey,
        expandType: ref(null), childrenColumnName, locale: ref({}),
      });
      const column = transform([])[0];
      const check = selectAll ? ((column.title as VNode).children as VNode[])[0]
        : (column.customRender as (cell: { record: Row; index: number }) => VNode)({ record: data.value[0], index: 0 });
      check.props!.onChange({ nativeEvent: { shiftKey: false } });
    });
  } finally {
    scope.stop();
  }
}

describe('本地表头查询与记录操作', () => {
  it('定位等待页面重置和新行渲染，仅查询该表的真实行，不触发选择', async () => {
    const { root, table, source, list, filter } = mount();
    const handle = table.value as RecordTableHandle;
    await filter('麻');
    expect(handle.hasQuery).toBe(true);
    const grid = all(root).find(item => item.type === 'table')!;
    const lookup = vi.fn(() => {
      expect(handle.hasQuery).toBe(false);
      expect(grid.props.dataSource).toContainEqual({ id: 'new', name: '新增' });
      return [];
    });
    Object.assign(grid, { querySelectorAll: lookup });
    handle.reset();
    source.value = [...source.value, { id: 'new', name: '新增' }];
    const pending = handle.focusRow('new');
    expect(lookup).not.toHaveBeenCalled();
    expect(await pending).toBe(false);
    expect(lookup).toHaveBeenCalledWith('tr[data-row-key]');
    expect(list.targets).toEqual([]);
  });

  it('全部隐藏后清空勾选和当前行，草稿完整保留，齿轮恢复列不自动复选', async () => {
    const { root, table, columns, tableId, matches, total, pageRows, list, source, operator, setVisible, detail, checked } = mount();
    tableId.value = 31800;
    columns.value = [{ dataIndex: 'seq', title: '行号' }, ...columns.value, { dataIndex: 'actions', title: '操作' }];
    await settle();
    await list.open(first);
    list.table.rowSelection.onChange([second.id, third.id]);
    checked.value = [third.id];
    detail.size.value = 1;
    expect(detail.hasPages.value).toBe(true);
    await setVisible(false);
    expect(content(root)).toContain('所有列已隐藏');
    expect(table.value?.allColumnsHidden).toBe(true);
    expect(await (table.value as RecordTableHandle).focusRow(first.id)).toBe(false);
    expect(operator()).toBeDefined();
    expect(matches.value).toEqual([]);
    expect(total.value).toBe(0);
    expect(pageRows.value).toEqual([]);
    expect(checked.value).toEqual([]);
    expect(detail.matched.value).toEqual([]);
    expect(detail.hasPages.value).toBe(false);
    expect(list.table.rowSelection.selectedRowKeys).toEqual([]);
    expect(list.current).toBeUndefined();
    expect(list.targets).toEqual([]);
    expect(list.previewOpen).toBe(false);
    expect(source.value).toEqual([first, second, third]);
    list.table.rowSelection.onChange([first.id]);
    await setVisible(true);
    expect(table.value?.allColumnsHidden).toBe(false);
    expect(matches.value).toEqual(source.value);
    expect(pageRows.value).toEqual(source.value);
    expect(checked.value).toEqual([]);
    expect(detail.hasPages.value).toBe(true);
    expect(list.targets).toEqual([]);
  });

  it('列定义尚未装载时不当作全部隐藏，服务端初载也保留正确的行定位', async () => {
    const { table, columns, tableId, query, list, pageRows, setVisible } = mount();
    tableId.value = 31900;
    columns.value = [];
    query.value = {};
    await list.open(second);
    await settle();
    expect(table.value?.allColumnsHidden).toBe(false);
    expect(list.current).toBe(second);
    columns.value = [{ dataIndex: 'name', title: '材料' }];
    await settle();
    expect(list.current).toBe(second);
    await setVisible(false);
    expect(list.current).toBeUndefined();
    expect(pageRows.value).toEqual([]);
    await setVisible(true);
    expect(list.targets).toEqual([]);
  });

  it('Ant 在本地翻页后单选、全选及反选仍保留同条件其他页的有效勾选', async () => {
    const { page, list, grid, filter } = mount();
    page.value = { current: 1, pageSize: 1 };
    await settle();
    toggleAntCheckbox(grid());
    expect(list.selected).toEqual([first]);
    page.value.current = 2;
    await settle();
    toggleAntCheckbox(grid());
    expect(list.selected).toEqual([first, second]);
    page.value.current = 3;
    await settle();
    toggleAntCheckbox(grid(), true);
    expect(list.selected).toEqual([first, second, third]);
    await settle();
    toggleAntCheckbox(grid(), true);
    expect(list.selected).toEqual([first, second]);
    await filter('3');
    expect(list.selected).toEqual([second]);
  });

  it('仅保留筛选结果内的勾选，不回退到隐藏当前行，重置不复选', async () => {
    const { list, filter, reset, displayed } = mount();
    await list.open(third);
    list.table.rowSelection.onChange([first.id, third.id]);
    expect(list.previewOpen).toBe(true);
    await filter('棉');
    expect(displayed()).toEqual([first, second]);
    expect(list.current).toBeUndefined();
    expect(list.previewOpen).toBe(false);
    expect(list.table.rowSelection.selectedRowKeys).toEqual([first.id]);
    expect(list.targets).toEqual([first]);
    await filter('找不到');
    expect(list.single).toBeUndefined();
    expect(list.targets).toEqual([]);
    list.table.rowSelection.onChange([third.id]);
    expect(list.table.rowSelection.selectedRowKeys).toEqual([]);
    reset();
    await settle();
    expect(displayed()).toHaveLength(3);
    expect(list.targets).toEqual([]);
  });

  it('排序不丢勾选，上下条使用屏幕次序，筛选外行即使持有旧引用也不能打开', async () => {
    const { list, filter, header, source } = mount();
    list.table.rowSelection.onChange([first.id, second.id]);
    await list.open(second);
    await filter('棉');
    header().onSort();
    await settle();
    header().onSort();
    await settle();
    expect(list.navigation.position).toBe('1 / 2');
    expect(list.navigation.previous).toBeUndefined();
    expect(list.targets).toEqual([second, first]);
    list.navigation.next?.();
    await settle();
    expect(list.current).toBe(first);
    await list.open(third);
    expect(list.current).toBe(first);
    expect(source.value).toEqual([first, second, third]);
  });

  it('树筛选保留祖先和已匹配的子行，点击副本仍定位原对象，不带出筛掉的子行', async () => {
    const parent = { ...first, name: '目录', children: [second, third] };
    const { list, displayed, filter } = mount([parent]);
    list.table.rowSelection.onChange([second.id, third.id]);
    await filter('棉');
    const copy = displayed()[0];
    expect(copy).not.toBe(parent);
    expect(copy.children).toEqual([second]);
    list.customRow(copy).onClick(click);
    expect(list.customRow(copy)['aria-current']).toBe(true);
    expect(list.current).toBe(parent);
    expect(list.single).toBe(second);
    expect(list.table.rowSelection.selectedRowKeys).toEqual([second.id]);
    expect(parent.children).toEqual([second, third]);
  });

  it('双击显示行打开原对象，旧表体的隐藏行不会触发离开确认或替换详情', async () => {
    const beforeLeave = vi.fn().mockResolvedValue(true);
    const open = vi.fn();
    const list = useRecordList(() => [first, second, third], { beforeLeave, open });
    const owner = Symbol('当前表格');
    const stale = list.customRow(third);
    list.table.recordView(owner, [{ ...second }, { ...first }]);
    list.table.rowSelection.onChange([first.id]);
    list.customRow({ ...second }).onDblclick(click);
    await settle();
    expect(beforeLeave.mock.calls[0][0]).toBe(second);
    expect(open.mock.calls[0][0]).toBe(second);
    expect(list.current).toBe(second);
    expect(list.selected).toEqual([first]);
    stale.onDblclick(click);
    await settle();
    expect(beforeLeave).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledOnce();
    expect(list.current).toBe(second);
  });

  it('单击已联动切换详情后的双击不重复打开，即使事件来自同一旧行绑定', async () => {
    const open = vi.fn();
    const list = useRecordList(() => [first, second], { isOpen: () => true, open });
    list.locate(first.id);
    const bindings = list.customRow(second);
    bindings.onClick(click);
    await settle();
    bindings.onDblclick(click);
    await settle();
    expect(list.current).toBe(second);
    expect(open).toHaveBeenCalledOnce();
  });

  it('保留由调用方管理的同条件跨页勾选，切到服务端查询时不拿本地旧条件裁剪', async () => {
    const { list, displayed, filter, page, query } = mount();
    page.value = { current: 1, pageSize: 1 };
    await filter('棉');
    list.table.rowSelection.onChange([first.id]);
    page.value.current = 2;
    await settle();
    expect(displayed()).toEqual([second]);
    list.table.rowSelection.onChange([first.id, second.id]);
    expect(list.selected).toEqual([first, second]);
    query.value = { headerFilters: [{ field: 'name', value: '另一页' }] };
    page.value = undefined;
    await settle();
    list.table.rowSelection.onChange([third.id]);
    expect(list.single).toBe(third);
  });

  it('同一列表的两个实例释放各自范围，解绑后不会残留上一张表的限制', async () => {
    const { list, filter, copies, enabled } = mount();
    copies.value = 2;
    await settle();
    await filter('棉');
    await filter('3', 1);
    list.table.rowSelection.onChange([second.id, first.id, third.id]);
    expect(list.selected).toEqual([second]);
    copies.value = 1;
    await settle();
    list.table.rowSelection.onChange([first.id, third.id]);
    expect(list.selected).toEqual([first]);
    enabled.value = false;
    await settle();
    list.table.rowSelection.onChange([third.id]);
    expect(list.selected).toEqual([third]);
  });

  it('页面使用 rows-change 回写时只清掉筛出的行，切页和换版本不继续勾选', async () => {
    const { list, page, header, filter, reset, source } = mount(undefined, true);
    await settle();
    list.table.rowSelection.onChange([first.id, third.id]);
    await filter('棉');
    expect(list.selected).toEqual([first]);
    header().onSort();
    await settle();
    header().onSort();
    await settle();
    expect(list.selected).toEqual([first]);
    reset();
    await settle();
    expect(list.selected).toEqual([first]);
    page.value = { current: 1, pageSize: 2 };
    await settle();
    expect(list.selected).toEqual([]);
    list.table.rowSelection.onChange([second.id]);
    await filter('棉');
    source.value = [{ ...first }, { ...second }];
    await settle();
    expect(list.selected).toEqual([]);
  });

  it('没有可用行键时不会定位首条草稿，异常勾选也不能选中全部缺键记录', async () => {
    const items = [{ name: '甲' }, { name: '乙' }];
    const list = useRecordList(() => items);
    expect(list.targets).toEqual([]);
    expect(list.table.rowSelection.getCheckboxProps(items[0]).disabled).toBe(true);
    list.table.rowSelection.onChange([undefined as unknown as string]);
    await list.open(items[1]);
    expect(list.targets).toEqual([]);
    expect(list.previewOpen).toBe(false);
  });

  it('筛选时更换数据会清空勾选，当前行和操作读取同键新版本', async () => {
    const { list, source, filter } = mount();
    await filter('棉');
    await list.open(first);
    list.table.rowSelection.onChange([second.id]);
    const refreshed = { ...first, name: '4 棉' };
    source.value = [third, refreshed, second];
    await settle();
    expect(list.selected).toEqual([]);
    expect(list.single).toBe(refreshed);
    source.value = [{ ...refreshed, name: '未命中' }];
    await settle();
    expect(list.targets).toEqual([]);
  });
});
