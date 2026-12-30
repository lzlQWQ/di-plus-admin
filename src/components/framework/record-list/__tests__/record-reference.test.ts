import { afterEach, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { useReferenceAnchors } from '/@/components/business/design/reference-table';
import RecordTable from '../record-table.vue';

vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

async function mount(required = false, query = true) {
  const root = node('root');
  const read = ref(query);
  const update = ref(true);
  const allowed = ref(true);
  const tableId = ref(901);
  const shown = ref(true);
  const anchors = useReferenceAnchors();
  const source = { dataIndex: 'ref_supplier_x', title: '供应商 · 地区', width: 125, reference: true, configurable: false,
    companyDisplay: () => '上海' };
  const fixed = { dataIndex: 'supplierId', title: '供应商', configurable: !required };
  const app = renderer.createApp({
    render: () => shown.value ? h(RecordTable, {
      tableId: tableId.value,
      columns: [
        { key: 'idx', title: '序号' },
        ...(allowed.value ? [fixed] : []),
        ...(anchors.visible('supplierId') ? [source, source, { ...source, dataIndex: 'supplierId' }] : []),
        { dataIndex: 'qty', title: '数量', dynamic: { field: { required: true } } },
        { dataIndex: 'actions', title: '操作' },
      ],
      dataSource: [{ supplierId: '9223372036854775806', qty: 2 }],
      onColumnVisibility: anchors.changed,
    }) : null,
  });
  app.config.globalProperties.$privilege = (key: string) => key.endsWith(':query') ? read.value : key.endsWith(':update') && update.value;
  app.component('a-button', container('button'));
  app.component('a-table', container('table'));
  app.mount(root);
  unmount = () => app.unmount();
  await vi.waitFor(() => expect(all(root).some(item => item.type === 'operator')).toBe(true));
  const operator = () => all(root).find(item => item.type === 'operator')?.props;
  const columns = () => all(root).find(item => item.type === 'table')!.props.columns as { dataIndex?: string; key?: string; width?: number }[];
  const keys = () => columns().map(c => c.dataIndex || c.key);
  return { root, anchors, read, update, allowed, tableId, shown, operator, columns, keys };
}

it('内嵌表按就绪后的授权锚加载，来源可单独排序、设宽和隐藏且设置不含回显函数', async () => {
  const { keys, columns, operator, anchors } = await mount();
  expect(anchors.visible('supplierId')).toBe(false);
  expect(keys()).toEqual(['idx', 'supplierId', 'qty', 'actions']);
  operator()!.onPreferences([
    { columnKey: 'supplierId', showFlag: true, sort: 2 },
    { columnKey: 'ref_supplier_x', showFlag: true, sort: 1, width: 171 },
    { columnKey: 'qty', showFlag: false, sort: 3 },
  ]);
  await settle();
  expect(keys()).toEqual(['idx', 'ref_supplier_x', 'supplierId', 'qty', 'actions']);
  expect(columns()[1].width).toBe(171);
  expect(anchors.visible('ref_supplier_x')).toBe(false);
  expect(operator()!.modelValue).toEqual([
    expect.objectContaining({ dataIndex: 'ref_supplier_x', width: 171 }),
    expect.objectContaining({ dataIndex: 'supplierId' }),
  ]);
  expect(operator()!.modelValue[0]).not.toHaveProperty('companyDisplay');
  operator()!.onPreferences([{ columnKey: 'ref_supplier_x', showFlag: false, sort: 2 }]);
  await settle();
  expect(keys()).toEqual(['idx', 'supplierId', 'qty', 'actions']);
  expect(operator()!.modelValue).toHaveLength(2);
  operator()!.onPreferences([{ columnKey: 'supplierId', showFlag: false, sort: 1 }]);
  await settle();
  expect(keys()).toEqual(['idx', 'qty', 'actions']);
  expect(operator()!.modelValue).toHaveLength(1);
});

it('内嵌表重新读取、切表、失去目标关联与卸载立即撤销旧锚，无读取权使用当前默认', async () => {
  const { root, read, update, allowed, tableId, shown, anchors, operator, keys } = await mount();
  operator()!.onPreferences([]);
  await settle();
  expect(keys()).toContain('ref_supplier_x');
  operator()!.onColumnsState(undefined);
  await settle();
  expect(keys()).not.toContain('ref_supplier_x');
  operator()!.onPreferences([]);
  await settle();
  tableId.value++;
  await settle();
  expect(anchors.visible('supplierId')).toBe(false);
  read.value = false;
  update.value = false;
  await settle();
  expect(operator()).toBeUndefined();
  expect(keys()).toContain('ref_supplier_x');
  allowed.value = false;
  await settle();
  expect(keys()).toEqual(['idx', 'qty', 'actions']);
  expect(content(root)).not.toContain('所有列已隐藏');
  allowed.value = true;
  await settle();
  expect(anchors.visible('supplierId')).toBe(true);
  shown.value = false;
  await settle();
  expect(anchors.visible('supplierId')).toBe(false);
});

it('仅有不可隐藏锚列也会先读取，只有写权限时可立即使用本次保存', async () => {
  const { read, operator, keys } = await mount(true);
  expect(operator()!.modelValue).toEqual([]);
  operator()!.onPreferences([{ columnKey: 'supplierId', showFlag: false, sort: 1 }]);
  await settle();
  expect(keys()).toContain('ref_supplier_x');
  expect(operator()!.modelValue).toEqual([expect.objectContaining({ dataIndex: 'ref_supplier_x' })]);
  read.value = false;
  await settle();
  operator()!.onPreferences([{ columnKey: 'ref_supplier_x', showFlag: false, sort: 1 }]);
  await settle();
  expect(keys()).toEqual(['idx', 'supplierId', 'qty', 'actions']);
});
