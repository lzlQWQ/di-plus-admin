import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import RecordTable from '/@/components/framework/record-list/record-table.vue';
import { detailHeader, useDetailPage } from '../detail-page';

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
  const pageIds = () => (all(root).find((item) => item.type === 'table')!.props.dataSource as Line[]).map((row) => row.id);
  return { app, source, checked, columns, grid, header, pageIds };
}

describe('整单明细表头先查询后分页', () => {
  it('跨页筛选、精确小数排序、过滤后编辑与校验定位均不改写原单顺序', async () => {
    const { app, source, checked, grid, header, pageIds } = await mount();
    checked.value = ['0'];
    grid.switchPage(2, 10);
    await settle();
    expect(pageIds()[0]).toBe('10');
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
    checked.value = ['20', '21'];
    source.value[21].name = '长裤';
    await settle();
    expect(checked.value).toEqual(['20']);
    expect(pageIds()).toEqual(['20']);
    grid.reveal(16);
    await settle();
    expect(pageIds()[6]).toBe('16');
    expect(source.value[21].id).toBe('21');
    app.unmount();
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
