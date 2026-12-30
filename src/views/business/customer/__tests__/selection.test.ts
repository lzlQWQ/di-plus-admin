import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { designKey } from '/@/components/business/design/page-design';
import type { CustomerShippingRow } from '/@/api/business/customer/customer-model';
import CustomerAddresses from '../customer-addresses.vue';

const api = vi.hoisted(() => ({ confirm: vi.fn(), warning: vi.fn(), valid: true }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.valid }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => false }) }));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: api.confirm }, message: { warning: api.warning }, theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('cell') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('combo') }));

const first = '90071992547409931';
const second = '90071992547409932';
let unmount: () => void;
beforeEach(() => { api.valid = true; });
afterEach(() => unmount?.());

async function mount() {
  const rows = ref<CustomerShippingRow[]>([
    { id: first, shippingAddress: '上海仓', preferred: true, rowExtensions: { zone: ['华东'], distance: ['12.001'] } },
    { id: second, shippingAddress: '天津仓', rowExtensions: { zone: ['华北'], distance: ['0'] } },
    { shippingAddress: '杭州仓', rowExtensions: { zone: ['华东'], distance: ['2.1'] } },
  ]);
  const access = reactive({ view: true, edit: true, viewAddress: true, editAddress: true, viewPreferred: true, editPreferred: true });
  const root = node('root');
  const app = renderer.createApp({
    render: () => h(CustomerAddresses, {
      modelValue: rows.value, 'onUpdate:modelValue': (next: CustomerShippingRow[]) => { rows.value = next; }, access, busy: false, syncAllowed: false,
    }),
  });
  app.provide(designKey as symbol, { rowFields: ref(['zone', 'distance'].map((code) => ({
    field: { anchor: 'rows.addresses', code, kind: code === 'zone' ? 'TEXT' : 'NUMBER', name: code, active: true, searchable: true },
    create: true, edit: true,
  }))) });
  for (const tag of ['button', 'input', 'checkbox']) app.component('a-' + tag, container(tag));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () =>
      h('table', attrs, (attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? [])),
  }));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const header = (field: string) => all(root).find((entry) => entry.type === 'header' && entry.props.field === field)!.props;
  const table = () => all(root).find((entry) => entry.type === 'table')!.props;
  const selection = () => table()['row-selection'];
  const shown = () => table().dataSource as { localKey: string; position: number; row: CustomerShippingRow }[];
  return { root, rows, access, header, selection, shown };
}

it('动态列按原地址取值，数值排序保留原行号，过滤和清空条件不会复选隐藏行', async () => {
  const { root, rows, header, selection, shown } = await mount();
  const added = shown()[2].localKey;
  selection().onChange([first, second, added]);
  header('distance').onSort();
  await settle();
  expect(shown().map((item) => item.position)).toEqual([2, 3, 1]);
  header('zone').onFilter('华东');
  await settle();
  expect(shown().map((item) => item.position)).toEqual([3, 1]);
  expect(selection().selectedRowKeys).toEqual([first, added]);
  selection().onChange([first, second]);
  await settle();
  expect(selection().selectedRowKeys).toEqual([first]);
  await click(root, '清空表头条件');
  expect(selection().selectedRowKeys).toEqual([first]);
  header('shippingAddress').onFilter('上海');
  await settle();
  await click(root, '删除所选（1）');
  api.confirm.mock.calls[0][0].onOk();
  await settle();
  expect(rows.value.map((row) => row.shippingAddress)).toEqual(['天津仓', '杭州仓']);
  expect(rows.value[1]).not.toHaveProperty('localKey');
});

it('动态值变化后立即更新可见范围，已打开的确认框不能删除移出筛选的行', async () => {
  const { root, rows, header, selection, shown } = await mount();
  header('zone').onFilter('华北');
  await settle();
  selection().onChange([second]);
  await settle();
  await click(root, '删除所选（1）');
  rows.value[1].rowExtensions = { zone: ['华东'] };
  await settle();
  expect(shown()).toEqual([]);
  expect(selection().selectedRowKeys).toEqual([]);
  api.confirm.mock.calls[0][0].onOk();
  expect(rows.value).toHaveLength(3);
  expect(api.warning).toHaveBeenCalled();
  await click(root, '新增地址');
  expect(shown()).toHaveLength(4);
});

it('收回默认地址修改权后只允许删除草稿，旧会话确认失效', async () => {
  const { root, rows, access, selection, shown } = await mount();
  const added = shown()[2].localKey;
  selection().onChange([first, added]);
  access.editPreferred = false;
  await settle();
  expect(selection().selectedRowKeys).toEqual([added]);
  expect(selection().getCheckboxProps(shown()[0]).disabled).toBe(true);
  await click(root, '删除所选（1）');
  api.valid = false;
  api.confirm.mock.calls[0][0].onOk();
  expect(rows.value).toHaveLength(3);
  access.editAddress = false;
  await settle();
  expect(content(root)).not.toContain('删除所选');
});
