import { computed, defineComponent, h, ref, ssrContextKey, toRaw } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import RecordTable from '/@/components/framework/record-list/record-table.vue';
import { detailHeader, useDetailPage, useSourceRowNumber } from '../detail-page';

vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('../page-design', () => ({}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

type Line = { id: string; name: string; amount: string; denied: string };

async function mount() {
  const source = ref<Line[]>(
    Array.from({ length: 22 }, (_, index) => ({
      id: String(index),
      name: index > 19 ? '夹克' : '长裤',
      amount: index === 20 ? '-1.09' : index === 21 ? '-1.2' : '0',
      denied: '无权内容',
    }))
  );
  const checked = ref<string[]>([]);
  const columns = ref([
    { dataIndex: 'name', ...detailHeader(false, (row: Line) => row.name) },
    { dataIndex: 'amount', ...detailHeader(true, (row: Line) => row.amount) },
    { dataIndex: 'denied', ...detailHeader(false, () => undefined) },
  ]);
  const root = node('root');
  const grid = useDetailPage(source, checked, (row) => row.id);
  const app = renderer.createApp({
    setup() {
      return () =>
        h(RecordTable, {
          ref: grid.detailTable,
          columns: columns.value,
          dataSource: source.value,
          localPage: grid.localPage.value,
          onQueryChange: grid.queryChanged,
          onLocalRows: grid.syncRows,
        });
    },
  });
  app.provide(ssrContextKey, { modules: new Set() });
  app.component('a-button', container('button'));
  app.component(
    'a-table',
    defineComponent({
      setup: (_, { attrs, slots }) => () =>
        h('table', attrs, (attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? [])),
    })
  );
  app.mount(root);
  await settle();
  const header = (field: string) => all(root).find((item) => item.type === 'header' && item.props.field === field)!.props;
  const visibleRows = () => all(root).find((item) => item.type === 'table')!.props.dataSource as Line[];
  const pageIds = () => visibleRows().map((row) => row.id);
  const numbers = () => visibleRows().map(grid.rowNumber);
  return { app, source, checked, columns, grid, header, pageIds, numbers };
}

describe('整单明细表头先查询后分页', () => {
  it('跨页筛选、精确小数排序、过滤后编辑与校验定位均不改写原单顺序', async () => {
    const { app, source, checked, grid, header, pageIds, numbers } = await mount();
    checked.value = ['0'];
    grid.switchPage(2, 10);
    await settle();
    expect(pageIds()[0]).toBe('10');
    expect(numbers()[0]).toBe(11);
    expect(checked.value).toEqual(['0']);
    header('name').onFilter('夹克');
    await settle();
    expect(checked.value).toEqual([]);
    expect(grid.page.value).toBe(1);
    expect(grid.matched.value).toHaveLength(2);
    expect(pageIds()).toEqual(['20', '21']);
    header('amount').onSort();
    await settle();
    expect(pageIds()).toEqual(['21', '20']);
    expect(numbers()).toEqual([22, 21]);
    checked.value = ['20', '21'];
    source.value[21].name = '长裤';
    await settle();
    expect(checked.value).toEqual(['20']);
    expect(pageIds()).toEqual(['20']);
    expect(numbers()).toEqual([21]);
    grid.reveal(16);
    await settle();
    expect(pageIds()[6]).toBe('16');
    expect(numbers()[6]).toBe(17);
    expect(source.value[21].id).toBe('21');
    app.unmount();
  });

  it('原单按明细对象定位同一物料的多条草稿，插入、删除及替换后不沿用旧序号', () => {
    const rows = ref([{ itemId: 'A' }, { itemId: 'B' }, { itemId: 'A' }]);
    const number = useSourceRowNumber(rows);
    const first = rows.value[0];
    const last = rows.value[2];
    expect([number(first), number(toRaw(last))]).toEqual([1, 3]);
    rows.value.unshift({ itemId: 'A' });
    expect(number(last)).toBe(4);
    rows.value.splice(1, 1);
    expect(number(first)).toBeUndefined();
    expect(number(last)).toBe(3);
    rows.value = [{ ...last }];
    expect(number(last)).toBeUndefined();
    expect(number(rows.value[0])).toBe(1);
  });

  it('跨页签报错显示原单行号，按该页签内的位置跳页', () => {
    const rows = ref(Array.from({ length: 24 }, (_, i) => ({ kind: i % 2 ? 'SIZE' : 'RESULT' })));
    const number = useSourceRowNumber(rows);
    const tab = ref('RESULT');
    const grid = useDetailPage(computed(() => rows.value.filter((row) => row.kind === tab.value)));
    const invalid = rows.value[21];
    expect(number(invalid)).toBe(22);
    expect(grid.rowNumber(invalid)).toBeUndefined();
    tab.value = invalid.kind;
    grid.switchPage(1, 10);
    expect(grid.rowNumber(invalid)).toBe(11);
    grid.reveal(grid.rowNumber(invalid)! - 1);
    expect(grid.page.value).toBe(2);
    expect(number(grid.matched.value[grid.offset.value])).toBe(22);
  });

  it('不可见值不命中，撤列清除条件，删除末页回退到有效页', async () => {
    const { app, source, columns, grid, header, pageIds } = await mount();
    header('denied').onFilter('无权内容');
    await settle();
    expect(pageIds()).toEqual([]);
    columns.value.pop();
    await settle();
    expect(grid.matched.value).toHaveLength(22);
    grid.switchPage(3, 10);
    await settle();
    expect(pageIds()).toEqual(['20', '21']);
    source.value.splice(20);
    await settle();
    expect(grid.page.value).toBe(2);
    expect(pageIds()[0]).toBe('10');
    app.unmount();
  });
});
