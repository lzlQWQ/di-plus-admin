import { defineComponent, h, provide, ref, shallowRef, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
import RecordTable from '/@/components/framework/record-list/record-table.vue';
import { useExtensionFilter } from '../extension-filter';
import { useRowColumns } from '../row-columns';
import { designKey, type provideDesign, type Visible, type Values } from '../page-design';
import Workspace from '../workspace.vue';
import FieldFilters from '../field-filters.vue';

const read = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: read }));
vi.mock('/@/store/modules/system/user', () => ({}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('../field-input.vue', () => ({ default: { render: () => null } }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('../extension-header.vue', () => ({
  default: { inheritAttrs: false, setup: (_: object, { attrs }: { attrs: object }) => () => h('extra', attrs) },
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('heading', attrs, slots.filter?.()),
  }),
}));

for (const [file, component] of [['workspace', Workspace], ['field-filters', FieldFilters]] as const) {
  const client = component as unknown as Record<string, unknown>;
  if (client.render || !client.ssrRender) continue;
  const filename = fileURLToPath(new URL('../' + file + '.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const template = compileTemplate({
    source: descriptor.template!.content, filename, id: filename, ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  client.render = new Function('Vue', template.code)(VueRuntime);
}

function field(code: string, kind: Visible['field']['kind']): Visible {
  return {
    field: { anchor: 'rows.lines', code, name: code, kind, active: true, searchable: true, inList: true },
    options: [{ id: '19000000000000000001', code: 'W', label: '王静' }],
    create: false,
    edit: false,
  };
}
const rows = [
  { id: '1', rowExtensions: { amount: ['-1.01'], owner: ['19000000000000000001'] } },
  { id: '2', rowExtensions: { amount: ['-1.0100000000000000001'], owner: ['999'] } },
];
function mount(render: () => ReturnType<typeof h>) {
  const root = node('root');
  const app = renderer.createApp({
    setup() {
      provideHeaderFilters();
      return render;
    },
  });
  app.provide(ssrContextKey, { modules: new Set() });
  app.component('a-button', container('button'));
  for (const name of ['a-form', 'a-form-item', 'a-input', 'a-drawer', 'a-pagination']) app.component(name, container(name));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('table', attrs, (attrs.columns as object[]).map(column => slots.headerCell?.({ column }))),
  }));
  app.mount(root);
  const get = (type: string, name?: string) => all(root).find(n => n.type === type && (!name || n.props.field === name))?.props;
  return { unmount: () => app.unmount(), get };
}

describe('业务动态表头', () => {
  it('工作簿业务记录和动态字段联查第一页，操作列只调宽，关闭工作簿后不破坏父级筛选', async () => {
    read.mockResolvedValue({ data: { rows, total: 70 } });
    const show = ref(true);
    const apply = vi.fn();
    const searchable = ref([field('amount', 'NUMBER')]);
    const columns = [{ dataIndex: 'amount', headerQuery: 'resize', headerFilterGroup: 'customer' }];
    const Host = defineComponent({
      setup() {
        useExtensionFilter('customer', searchable, () => ({}), apply);
        provide(designKey, {
          resource: 'customer', access: ref({ query: true }), filters: ref({}), fields: searchable,
          columns: ref(columns), searchable, pinned: ref([]), schema: ref(),
        } as unknown as ReturnType<typeof provideDesign>);
        return () => show.value ? h(Workspace) : h(RecordTable, { columns, query: {}, dataSource: rows });
      },
    });
    const view = mount(() => h(Host));
    await settle();
    expect(view.get('heading', 'action')!.resizeOnly).toBe(true);
    expect(view.get('heading', 'record')!.filterOnly).toBe(true);
    view.get('heading', 'record')!.onFilter('订单');
    await settle();
    view.get('extra')!.onApply(['9']);
    await settle();
    expect(read).toHaveBeenCalledTimes(3);
    expect(read).toHaveBeenLastCalledWith('/admin/pageFields/customer/page', expect.objectContaining({
      keyword: '订单', page: 1, extensionFilter: '{"amount":["9"]}',
    }));
    expect(view.get('table')!.dataSource).toHaveLength(rows.length);
    expect(apply).not.toHaveBeenCalled();
    show.value = false;
    await settle();
    view.get('extra')!.onApply(['0']);
    expect(apply).toHaveBeenCalledExactlyOnceWith({ amount: ['0'] }, expect.any(Function));
    view.unmount();
  });
  it('按真实数值对完整本地明细排序后再分页，人员按标签筛选，撤权后恢复且不更改原数组', async () => {
    const rowFields = shallowRef([field('amount', 'NUMBER'), field('owner', 'USER')]);
    const columns = useRowColumns({ rowFields } as ReturnType<typeof provideDesign>);
    const onLocalRows = vi.fn();
    const view = mount(() => h(RecordTable, {
      columns: columns.columns('lines'), dataSource: rows, localPage: { current: 1, pageSize: 1 }, onLocalRows,
    }));
    const heading = (key: string) => view.get('heading', key)!;
    const data = () => view.get('table')!.dataSource;
    expect(heading('amount').resizeOnly).toBe(false);
    heading('amount').onSort();
    await settle();
    expect(data()[0]).toBe(rows[1]);
    expect(onLocalRows).toHaveBeenLastCalledWith([rows[1], rows[0]]);
    heading('owner').onFilter('999');
    await settle();
    expect(data()).toHaveLength(0);
    heading('owner').onFilter('王静');
    await settle();
    expect(data()[0]).toBe(rows[0]);
    rowFields.value = [rowFields.value[0]];
    await settle();
    expect(data()[0]).toBe(rows[1]);
    expect(rows.map(r => r.id)).toEqual(['1', '2']);
    view.unmount();
  });

  it('分页只提交一次动态筛选，保留其他授权条件，撤权后即使已有浮层也不能提交', async () => {
    const query = { pageNum: 3 };
    const current: Values = { owner: ['@me'], stale: ['1'] };
    const apply = vi.fn();
    const searchable = ref([field('owner', 'USER'), field('amount', 'NUMBER')]);
    const Filter = defineComponent({
      setup() {
        useExtensionFilter('customer', searchable, () => current, apply);
        return () => null;
      },
    });
    const view = mount(() => h('div', [
      h(Filter),
      h(RecordTable, { query, columns: [
        { dataIndex: 'source.amount', headerQuery: 'resize', headerFilterGroup: 'customer', headerFilterField: 'amount' },
        { dataIndex: 'other', headerQuery: 'resize', headerValue: () => '本页' },
      ], dataSource: rows }),
    ]));
    expect(view.get('heading', 'source.amount')!.resizeOnly).toBe(true);
    expect(view.get('heading', 'other')!.resizeOnly).toBe(true);
    const filter = view.get('extra')!;
    filter.onApply(['0']);
    expect(apply).toHaveBeenCalledExactlyOnceWith({ owner: ['@me'], amount: ['0'] }, expect.any(Function));
    expect(view.get('table')!.dataSource).toBe(rows);
    expect(query).toEqual({ pageNum: 3 });
    searchable.value = [];
    await settle();
    filter.onApply(['2']);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(view.get('extra')).toBeUndefined();
    view.unmount();
  });
});
