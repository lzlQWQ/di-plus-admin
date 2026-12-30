import { computed, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import { CompanyTools, TableOperator } from '/@/test-utils/reference-layout';
import CategoryList from '../list.vue';

const parentId = '900719925474099353';
const leaf = { id: '900719925474099354', parentId, kindId: '50' };
const parent = { id: parentId, parentId: '90', children: [leaf] };
type Row = { id: string; parentId?: string; children?: Row[] };
const rows = ref<Row[]>([{ id: '90', children: [parent] }]);
const readable = ref(true);
vi.mock('/@/components/business/product/catalog', () => ({
  useCatalogTable: () => ({
    user: { permissionsReady: true, hasPermission: (key: string) => key === 'material:category:query' },
    list: { selected: [] }, query: {}, displayRows: rows, columns: ref([{ dataIndex: 'name' }]), failed: ref(false), refresh: vi.fn(),
    view: (key: string) => key !== 'parentId' || readable.value,
  }),
}));
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: <T,>(options: { source: string; rows: () => T[]; id: (row: T) => string | undefined; enabled: () => boolean }) => ({
    columns: computed(() => options.enabled() ? [{
      dataIndex: options.source, reference: true, title: '上级分类现值·名称',
      ids: options.rows().map(options.id),
      companyDisplay: options.id,
    }] : []),
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: CompanyTools }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/archive-import.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/dict-label/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('../form.vue', () => ({ default: () => null }));

it('物料分类按可见树和真实父键引用，不借用分类类型，不穿透被过滤的父层', async () => {
  const app = renderer.createApp(CategoryList);
  for (const name of ['form', 'form-item', 'button', 'input', 'space', 'row', 'card', 'alert', 'tag', 'result']) app.component('a-' + name, container(name));
  for (const name of ['SearchOutlined', 'ReloadOutlined', 'PlusOutlined']) app.component(name, container('icon'));
  const root = node('root');
  const columns = () => all(root).find((el) => el.type === 'table')!.props.columns.filter((col: { reference?: boolean }) => col.reference);
  try {
    app.mount(root);
    await vi.dynamicImportSettled();
    await settle();
    expect(columns()[0]).toMatchObject({ dataIndex: 'materialCategory', headerQuery: 'resize', ids: [undefined, '90', parentId] });
    expect(columns()[0].companyDisplay(leaf)).toBe(parentId);
    const settings = all(root).find(el => el.type === 'operator')!.props.onColumnsState;
    settings([{ columnKey: 'name', showFlag: false, sort: 1 }]);
    await settle();
    expect(columns()).toHaveLength(0);
    settings([]);
    await settle();
    expect(columns()[0].companyDisplay(leaf)).toBe(parentId);
    rows.value = [leaf];
    await settle();
    expect(columns()[0].ids).toEqual([undefined]);
    expect(columns()[0].companyDisplay(leaf)).toBeUndefined();
    readable.value = false;
    await settle();
    expect(columns()).toHaveLength(0);
  } finally {
    app.unmount();
  }
});
