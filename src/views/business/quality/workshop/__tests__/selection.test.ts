import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import type { Summary } from '/@/api/business/quality/workshop/workshop-model';
import WorkshopList from '../list.vue';

const api = vi.hoisted(() => ({ summary: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/api/business/quality/workshop/workshop-api', () => ({
  workshopApi: { page: async () => ({ data: { list: [], total: 0 } }), summary: api.summary },
}));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true, canEditField: () => true,
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (resource: string, field: string) => !api.denied.has(resource + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn() }, theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('@ant-design/icons-vue', () => ({
  DownOutlined: () => null, UpOutlined: () => null, SearchOutlined: () => null, ReloadOutlined: () => null, PlusOutlined: () => null,
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ searchable: ref([]), activeCount: ref(0), filters: ref({}), schema: ref() }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: () => null }));
vi.mock('../form.vue', () => ({ default: () => null }));

const first = { mpsId: '90071992547409938', mpsNo: 'ZD01', inspectionQty: '10' };
const second = { mpsId: '90071992547409939', mpsNo: 'ZD02', inspectionQty: '22' };
const color = { ...second, itemCode: 'K-01', color: '红/白' };
let unmount: () => void;
beforeEach(() => {
  api.denied = reactive(new Set<string>());
  api.summary.mockImplementation(async (query) => ({
    data: query.itemCode ? [{ ...color, sizeName: 'XL' }] : query.mpsId ? [color] : [first, second],
  }));
});
afterEach(() => unmount?.());

async function mount() {
  const root = node('root');
  const app = renderer.createApp(WorkshopList);
  app.config.globalProperties.$privilege = () => true;
  app.directive('privilege', {});
  for (const name of ['form', 'form-item', 'row', 'radio-group', 'radio-button', 'input', 'space', 'button', 'card', 'pagination',
    'modal', 'list', 'list-item', 'tag', 'alert']) app.component('a-' + name, container(name));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () =>
      h('table', attrs, (attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? [])),
  }));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const table = () => all(root).filter((item) => item.type === 'table')[1].props;
  const custom = (row: Summary) => table()['custom-row'](row);
  const summaryOperator = () => all(root).find((item) => item.type === 'operator'
    && item.props.tableId === TABLE_ID_CONST.BUSINESS.QUALITY_WORKSHOP_SUMMARY);
  const hideNumber = async () => {
    await vi.waitFor(() => expect(summaryOperator()).toBeDefined());
    summaryOperator()!.props.onPreferences([{ columnKey: 'mpsNo', sort: 1, showFlag: false }]);
    await settle();
    expect(table().columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'mpsNo' }));
  };
  return { root, table, custom, hideNumber };
}

it('隐藏制单号后仍能按原制单及完整款色下钻，筛选隐藏当前行后不沿用旧目标', async () => {
  const { root, custom, hideNumber, table } = await mount();
  await click(root, '制单汇总');
  await hideNumber();
  custom(first).onClick({ detail: 1 });
  await settle();
  all(root).filter((item) => item.type === 'header' && item.props.field === 'inspectionQty').at(-1)!.props.onFilter('22');
  await settle();
  expect(all(root).find((item) => item.type === 'button' && content(item) === '查看款色')!.props.disabled).toBe(true);
  custom(second).onClick({ detail: 1 });
  await settle();
  await click(root, '查看款色');
  expect(api.summary).toHaveBeenLastCalledWith(expect.objectContaining({ mpsId: second.mpsId, status: 'RESULT' }));
  await hideNumber();
  custom(color).onDblclick({});
  await settle();
  expect(api.summary).toHaveBeenLastCalledWith(expect.objectContaining({ mpsId: second.mpsId, itemCode: color.itemCode, color: color.color }));
  expect(table().dataSource[0].sizeName).toBe('XL');
  expect(content(root)).not.toContain('查看尺码');
});

it('未获颜色查看权时不显示下钻按钮，也不能通过双击发出下一层请求', async () => {
  api.denied.add('qualityWorkshop.color');
  const { root, custom } = await mount();
  await click(root, '制单汇总');
  expect(content(root)).not.toContain('查看款色');
  custom(second).onDblclick({});
  await settle();
  expect(api.summary).toHaveBeenCalledOnce();
});

it('按回车下钻后关闭窗口，迟到结果不会重新弹出', async () => {
  const { root, custom } = await mount();
  await click(root, '制单汇总');
  let finish!: (value: { data: Summary[] }) => void;
  api.summary.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  custom(second).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
  await settle();
  expect(api.summary).toHaveBeenCalledTimes(2);
  const modal = () => all(root).find((item) => item.type === 'modal' && item.props.title === '车间质检汇总')!.props;
  modal().onCancel();
  finish({ data: [color] });
  await settle();
  expect(modal().open).toBe(false);
  expect(content(root)).not.toContain('查看尺码');
});

it('汇总下钻拒绝另一制单的结果，工票撤权即收起，恢复后需重新操作', async () => {
  const { root, custom, table } = await mount();
  await click(root, '制单汇总');
  api.summary.mockResolvedValueOnce({ data: [{ ...color, mpsId: first.mpsId }] });
  custom(second).onDblclick({});
  await settle();
  expect(table().dataSource).toEqual([first, second]);
  const modal = () => all(root).find((item) => item.type === 'modal' && item.props.title === '车间质检汇总')!.props;
  let finish!: (data: unknown) => void;
  api.summary.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  custom(second).onDblclick({});
  await settle();
  api.denied.add('cuttingPlan.ticketStatus');
  api.denied.clear();
  finish({ data: [color] });
  await settle();
  expect(modal().open).toBe(false);
  expect(content(root)).not.toContain('查看尺码');
  await click(root, '制单汇总');
  expect(table().dataSource).toEqual([first, second]);
});
