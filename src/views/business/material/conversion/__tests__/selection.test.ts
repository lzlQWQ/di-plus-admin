import { computed, reactive, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { TableOperator } from '/@/test-utils/reference-layout';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import ConversionList from '../list.vue';

const search = vi.fn();
const query = reactive<{ disabledFlag?: boolean }>({});
const readable = ref(true);
const row = { id: '90071992547409938', purchaseUnitId: '9223372036854775700', processUnitId: '66', disabledFlag: false, name: '不应带入名称' };
const list = reactive<{ single?: typeof row; selected: string[] }>({ selected: [] });
vi.mock('/@/components/business/product/catalog', () => ({
  useCatalogTable: () => ({
    query,
    list,
    columns: ref([{ dataIndex: 'purchaseUnitId' }, { dataIndex: 'processUnitId' }]),
    displayRows: ref([row]),
    search,
    user: { permissionsReady: true, hasPermission: () => true },
    locked: ref(false),
    failed: ref(false),
    view: (key: string) => key !== 'processUnitId' || readable.value,
  }),
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/dict-label/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: (options: { source: string; enabled: () => boolean; id: (row: object) => string }) => ({
    columns: computed(() => options.enabled() ? [{
      dataIndex: 'ref-' + options.source, reference: true, title: '换算规则', companyDisplay: options.id, headerValue: options.id,
    }] : []),
  }),
}));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('../form.vue', () => ({ default: () => null }));

it('物料带入默认查启用规则，仅允许单选且可见的单位，不复制规则名称或其他字段', async () => {
  const onPick = vi.fn();
  const app = renderer.createApp(ConversionList, { pickForItem: true, onPick });
  for (const tag of ['form', 'row', 'form-item', 'input', 'space', 'button', 'card', 'pagination', 'alert', 'tag', 'result']) {
    app.component('a-' + tag, container(tag));
  }
  for (const icon of ['SearchOutlined', 'ReloadOutlined', 'PlusOutlined']) app.component(icon, () => null);
  const root = node('root');
  const label = '带入采购和工艺单位';
  const action = () => all(root).find((item) => item.type === 'button' && content(item).trim() === label)!.props;
  try {
    app.mount(root);
    await settle();
    expect(search).toHaveBeenCalledOnce();
    expect(query.disabledFlag).toBe(false);
    expect(content(root)).not.toContain('新建');
    const columns = () => all(root).find((el) => el.type === 'table')!.props.columns.filter((column: { reference?: boolean }) => column.reference);
    expect(columns()).toHaveLength(1);
    expect(columns()[0]).toMatchObject({ dataIndex: 'ref-materialConversion', headerQuery: 'resize' });
    expect(columns()[0].companyDisplay(row)).toBe(row.id);
    const settings = all(root).find((el) => el.type === 'operator')!.props.onColumnsState;
    settings([{ columnKey: 'purchaseUnitId', showFlag: false, sort: 1 }]);
    await settle();
    expect(columns()).toHaveLength(0);
    settings([]);
    await settle();
    expect(columns()[0].companyDisplay(row)).toBe(row.id);
    expect(action().disabled).toBe(true);
    list.single = { ...row, disabledFlag: true };
    await settle();
    expect(action().disabled).toBe(true);
    action().onClick();
    list.single = row;
    readable.value = false;
    await settle();
    expect(columns()).toHaveLength(0);
    expect(action().disabled).toBe(true);
    action().onClick();
    expect(onPick).not.toHaveBeenCalled();
    readable.value = true;
    await settle();
    await click(root, label);
    expect(onPick).toHaveBeenCalledExactlyOnceWith({ purchaseUnitId: row.purchaseUnitId, processUnitId: row.processUnitId });
  } finally {
    app.unmount();
  }
});
