import { defineComponent, h, provide, ref, shallowRef, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
import RecordTable from '/@/components/framework/record-list/record-table.vue';
import { reconcileAppliedFilters, useExtensionFilter } from '../extension-filter';
import { useRowColumns } from '../row-columns';
import { designKey, type provideDesign, type Visible, type Values } from '../page-design';
import Workspace from '../workspace.vue';
import FieldFilters from '../field-filters.vue';
import SourceFilter from '../source-filter.vue';
import { invalidatePublished, published } from '../published';

const read = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: read }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ id: '19000000000000000001', permissionsReady: true, hasPermission: () => true, canViewField: () => true }),
}));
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
vi.mock('/@/components/support/table-operator/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs }) => () => h('settings', attrs),
  }),
}));

for (const [file, component] of [['workspace', Workspace], ['field-filters', FieldFilters], ['source-filter', SourceFilter]] as const) {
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
  app.config.globalProperties.$privilege = (permission: string) => permission === 'support:tableColumn:query';
  app.component('a-button', container('button'));
  for (const name of ['a-form', 'a-row', 'a-form-item', 'a-input', 'a-drawer', 'a-pagination', 'a-alert', 'a-popover', 'a-space']) app.component(name, container(name));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('table', attrs, (attrs.columns as object[]).map(column => slots.headerCell?.({ column }))),
  }));
  app.mount(root);
  const get = (type: string, name?: string) => all(root).find(n => n.type === type && (!name || n.props.field === name))?.props;
  return { unmount: () => app.unmount(), get };
}

describe('业务动态表头', () => {
  it('字段仍可查但本人不在人员范围时同步移除整条人员条件，其他条件和原对象不变', () => {
    const staff = field('owner', 'USERS');
    const amount = field('amount', 'NUMBER');
    const before = { owner: ['@me', '723'], amount: ['0'] };
    const apply = vi.fn();
    staff.options.push({ id: '723', code: '', label: '王静' });
    reconcileAppliedFilters([staff, amount], before, apply);
    expect(apply).not.toHaveBeenCalled();
    staff.options.shift();
    reconcileAppliedFilters([staff, amount], before, apply);
    expect(apply).toHaveBeenCalledExactlyOnceWith('{"amount":["0"]}');
    expect(before.owner).toEqual(['@me', '723']);
    reconcileAppliedFilters([staff], { owner: ['@me'] }, apply);
    expect(apply).toHaveBeenLastCalledWith(undefined);
  });

  it('报表来源回读后本人被排除，仅重新应用一次剩余数字条件，恢复权限不复用旧选择', async () => {
    const schema = (revision: number, self: boolean) => {
      const staff = field('owner', 'USERS');
      if (!self) staff.options[0].id = '19000000000000000002';
      return { data: { revision, appearance: {}, fields: [staff, field('amount', 'NUMBER')] } };
    };
    read.mockResolvedValueOnce(schema(1, true));
    const value = ref<string | undefined>('{"owner":["@me"],"amount":["0"]}');
    const apply = vi.fn((next?: string) => { value.value = next; });
    const view = mount(() => h(SourceFilter, { module: 'productionOrder', value: value.value, onApply: apply }));
    try {
      await settle();
      expect(apply).not.toHaveBeenCalled();
      read.mockResolvedValueOnce(schema(2, false));
      invalidatePublished('productionOrder', 1);
      await settle();
      expect(apply).toHaveBeenCalledExactlyOnceWith('{"amount":["0"]}');
      read.mockResolvedValueOnce(schema(3, true));
      invalidatePublished('productionOrder', 2);
      await settle();
      expect(apply).toHaveBeenCalledTimes(1);
      expect(value.value).toBe('{"amount":["0"]}');
    } finally {
      view.unmount();
      published.value = {};
    }
  });

  it('报表的来源列表和详情分别控显，发布回读期间不保留旧字段名与值', async () => {
    const column = (code: string, inList: boolean) => {
      const f = field(code, 'TEXT');
      Object.assign(f.field, { anchor: 'record', searchable: false, inList });
      return f;
    };
    const schema = (revision: number, formHidden: string[]) => ({ data: {
      revision, appearance: { hidden: ['ext_1'], formHidden },
      fields: [column('ext_1', true), column('ext_2', true), column('ext_3', false), field('ext_4', 'TEXT')],
    } });
    read.mockResolvedValueOnce(schema(1, ['ext_2']));
    const source = shallowRef<InstanceType<typeof SourceFilter>>();
    const view = mount(() => h(SourceFilter, { module: 'productionOrder', ref: source }));
    const detail = () => source.value!.fields.map(item => item.field.code);
    const list = () => source.value!.columns.map(item => item.dataIndex);
    const row = { extensions: { ext_1: ['许可'] } };
    try {
      await settle();
      expect(list()).toEqual(['ext_2']);
      expect(detail()).toEqual(['ext_1', 'ext_3']);
      expect(source.value!.display('ext_1', row)).toBe('许可');
      let done!: (result: unknown) => void;
      read.mockReturnValueOnce(new Promise(resolve => { done = resolve; }));
      invalidatePublished('productionOrder', 1);
      await settle();
      expect(list()).toEqual([]);
      expect(detail()).toEqual([]);
      expect(source.value!.display('ext_1', row)).toBe('');
      done(schema(2, ['ext_1']));
      await settle();
      expect(list()).toEqual(['ext_2']);
      expect(detail()).toEqual(['ext_2', 'ext_3']);
    } finally {
      view.unmount();
      published.value = {};
    }
  });
  it('明细偏好仅处理当前授权列，新增列和必填、操作列保留，切换表号清除上张表的偏好', async () => {
    const id = ref(31502);
    const required = { dataIndex: 'quantity', title: '数量 *' };
    const remove = { dataIndex: 'remove', title: '操作', headerQuery: false };
    const fixed = { dataIndex: 'name', title: '名称' };
    const dynamic = { dataIndex: 'ext_amount', title: '单价', headerValue: () => '采购价' };
    const current = shallowRef<object[]>([required, fixed, dynamic, remove]);
    const view = mount(() => h(RecordTable, { columns: current.value, dataSource: rows, tableId: id.value }));
    await vi.waitFor(() => expect(view.get('settings')).toBeDefined());
    const keys = () => view.get('table')!.columns.map((c: {dataIndex:string}) => c.dataIndex);
    expect(view.get('settings')!.modelValue.map((c: {dataIndex:string}) => c.dataIndex)).toEqual(['name', 'ext_amount']);
    view.get('settings')!.onPreferences([
      { columnKey: 'name', showFlag: false, sort: 2 }, { columnKey: 'quantity', showFlag: false, sort: 3 },
      { columnKey: 'ext_amount', showFlag: true, sort: 1, width: 248 }, { columnKey: 'secret', showFlag: true, sort: 4 },
    ]);
    await settle();
    expect(keys()).toEqual(['quantity', 'ext_amount', 'remove']);
    expect(view.get('table')!.columns[1]).toMatchObject({ width: 248, headerValue: dynamic.headerValue });
    expect(view.get('settings')!.modelValue).toEqual([
      expect.objectContaining({ dataIndex: 'ext_amount', width: 248, showFlag: true }),
      expect.objectContaining({ dataIndex: 'name', showFlag: false }),
    ]);
    current.value = [required, fixed, { dataIndex: 'added', title: '补充' }, remove];
    await settle();
    expect(keys()).toEqual(['quantity', 'added', 'remove']);
    current.value = [fixed, remove];
    await settle();
    expect(view.get('table')).toBeUndefined();
    expect(view.get('settings')!.modelValue).toEqual([expect.objectContaining({ dataIndex: 'name', showFlag: false })]);
    id.value++;
    await settle();
    expect(keys()).toEqual(['name', 'remove']);
    view.unmount();
  });

  it('服务端列被收回只移除该列排序和筛选，保留查询区提供的其他字段并只重新查询一次', async () => {
    const columns = shallowRef([{ dataIndex: 'number' }, { dataIndex: 'private' }]);
    const query = { headerSort: { field: 'private', asc: true }, headerFilters: [
      { field: 'private', value: '1' }, { field: 'department', value: '采购部' },
    ] };
    const onQueryChange = vi.fn();
    const view = mount(() => h(RecordTable, { columns: columns.value, dataSource: rows, query, onQueryChange }));
    columns.value = [columns.value[0]];
    await settle();
    expect(query.headerSort).toBeUndefined();
    expect(query.headerFilters).toEqual([{ field: 'department', value: '采购部' }]);
    expect(onQueryChange).toHaveBeenCalledOnce();
    expect(view.get('table')!.dataSource).toEqual(rows);
    view.unmount();
  });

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
          columns: ref(columns), searchable, pinned: ref([]), schema: ref(), layoutStale: ref(false), readingLayout: ref(false),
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
    view.get('a-form')!.onSubmit();
    await settle();
    expect(read).toHaveBeenCalledTimes(4);
    expect(read).toHaveBeenLastCalledWith('/admin/pageFields/customer/page', expect.objectContaining({
      keyword: '订单', page: 1, extensionFilter: '{"amount":["9"]}',
    }));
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

  it('服务端来源列可排序并保留原字段筛选器，仅排序列不会生成文本筛选', async () => {
    const query = ref<{ headerSort?: { field: string; asc: boolean } }>({});
    const apply = vi.fn();
    const Filter = defineComponent({
      setup() {
        useExtensionFilter('customer', ref([field('owner', 'USER')]), () => ({}), apply);
        return () => null;
      },
    });
    const view = mount(() => h('div', [
      h(Filter),
      h(RecordTable, { query: query.value, columns: [
        { dataIndex: 'owner', headerQuery: true, headerFilterGroup: 'customer' },
        { dataIndex: 'onlySort', headerQuery: 'sort' },
      ], dataSource: rows }),
    ]));
    await settle();
    const owner = view.get('heading', 'owner')!;
    expect(owner.customFilter).toBe(true);
    expect(owner.resizeOnly).toBe(false);
    owner.onSort();
    await settle();
    expect(query.value.headerSort).toEqual({ field: 'owner', asc: true });
    view.get('extra')!.onApply(['@me']);
    expect(apply).toHaveBeenCalledExactlyOnceWith({ owner: ['@me'] }, expect.any(Function));
    expect(view.get('heading', 'onlySort')!.customFilter).toBe(true);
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
