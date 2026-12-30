import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { designKey, type provideDesign } from '/@/components/business/design/page-design';
import type { ItemFactory } from '/@/api/business/product/item/item-model';
import ItemFactories from '../components/item-factories.vue';

const rights = reactive({ query: true, view: true, edit: true });
const focus = vi.hoisted(() => vi.fn());
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    canViewField: () => rights.view, canEditField: () => rights.edit, hasPermission: () => rights.query,
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/components/framework/record-list/row-focus', () => ({ focusTableRow: focus }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/record-list/record-preview.vue', () => ({ default: container('preview') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('partner') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('local-field') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: container('local-fields') }));

const east = { factoryId: '9223372036854775806', factoryCode: 'A01', factoryName: '东厂' };
const west = { factoryId: '9223372036854775807', factoryCode: 'B02', factoryName: '西厂' };
let close: () => void;
afterEach(() => {
  close?.();
  rights.view = rights.query = rights.edit = true;
});

async function mount() {
  const root = node('root');
  const draft = ref<ItemFactory[]>([{ ...east }, { ...west }]);
  const active = ref(true);
  const pane = ref<InstanceType<typeof ItemFactories>>();
  const app = renderer.createApp(defineComponent({
    setup: () => () => h(ItemFactories, {
      ref: pane, modelValue: draft.value, readonly: false, active: active.value,
      'onUpdate:modelValue': (value: ItemFactory[]) => { draft.value = value; },
    }),
  }));
  app.provide(designKey, {
    rowFields: ref([{ field: { active: true, name: '测试', anchor: 'rows.factories', code: 'ext_test', kind: 'TEXT' } }]),
  } as unknown as ReturnType<typeof provideDesign>);
  for (const tag of ['button', 'input', 'popconfirm', 'pagination']) app.component('a-' + tag, container(tag));
  app.component('a-table', defineComponent({
    setup: (_, { attrs, slots }) => () => {
      const columns = attrs.columns as object[];
      return h('table', attrs, [
        ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
        ...(attrs.dataSource as object[]).map((record) => h('tr', columns.flatMap((column) => slots.bodyCell?.({ record, column }) ?? []))),
      ]);
    },
  }));
  app.mount(root);
  close = () => app.unmount();
  await settle();
  const nodes = (tag: string) => all(root).filter((entry) => entry.type === tag);
  const first = (tag: string) => nodes(tag)[0].props;
  const table = () => first('table');
  return { root, draft, active, pane, nodes, first, table };
}

describe('指定加工厂整表', () => {
  it('来源列与同名本地扩展独立，编辑只改当前行，预览使用详情授权，切页和撤权关闭读取', async () => {
    const { root, first, nodes, table, draft, active } = await mount();
    expect(nodes('tr')).toHaveLength(2);
    expect(content(root)).toContain('加工厂 #' + west.factoryId);
    expect(nodes('local-field')).toHaveLength(2);
    expect(table().columns.map((column: { dataIndex: string }) => column.dataIndex)).toContain('ext_test');
    nodes('input')[1].props['onUpdate:value']('W-001');
    expect(draft.value).toEqual([east, { ...west, factoryItemCode: 'W-001' }]);
    first('preview').list.open(draft.value[1]);
    await settle();
    expect(first('preview').columns).toContainEqual(expect.objectContaining({ dataIndex: 'ref.factory.detail' }));
    first('preview').list.closePreview();
    active.value = false;
    await settle();
    expect(content(root)).not.toContain('加工厂 #');
    active.value = true;
    rights.edit = false;
    await settle();
    expect(first('input').disabled).toBe(true);
    expect(nodes('partner')).toHaveLength(0);
    rights.query = false;
    await settle();
    expect(nodes('table')).toHaveLength(0);
  });
  it('切换勾选时拒绝旧移除确认，保存重排后仍能按加工厂主键保留选择', async () => {
    const { pane, first, table, draft } = await mount();
    table().rowSelection.onChange([east.factoryId]);
    await settle();
    first('popconfirm').onOpenChange(true);
    table().rowSelection.onChange([west.factoryId]);
    await settle();
    first('popconfirm').onConfirm();
    expect(draft.value).toHaveLength(2);
    const restore = pane.value!.capturePosition();
    draft.value = [{ ...west }, { ...east }];
    await settle();
    restore();
    await settle();
    expect(table().rowSelection.selectedRowKeys).toEqual([west.factoryId]);
    first('popconfirm').onOpenChange(true);
    first('popconfirm').onConfirm();
    await settle();
    expect(draft.value).toEqual([east]);
  });
  it('选择后清除筛选并定位新增行，重复选择或撤权后的旧事件不追加', async () => {
    const { draft, nodes, first, table } = await mount();
    nodes('header').find((node) => node.props.field === 'factoryCode')!.props.onFilter('B02');
    await settle();
    expect(table().dataSource).toEqual([west]);
    const pick = first('partner').onPick;
    pick({ id: east.factoryId, name: east.factoryName });
    pick({ id: '41', code: 'C03', name: '南厂' });
    await settle();
    expect(table().dataSource).toHaveLength(3);
    expect(focus).toHaveBeenCalledWith(expect.anything(), '41', 'factoryItemCode', true);
    rights.edit = false;
    pick({ id: '42', code: 'D04', name: '北厂' });
    expect(draft.value).toHaveLength(3);
  });
});
