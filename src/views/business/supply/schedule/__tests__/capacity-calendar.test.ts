import { afterEach, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import dayjs from 'dayjs';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import CapacityCalendar from '../components/capacity-calendar.vue';

const api = vi.hoisted(() => ({ capacities: vi.fn(), workloads: vi.fn(), saveCapacity: vi.fn(), history: vi.fn() }));
vi.mock('/@/api/business/supply/schedule/schedule-api', () => ({ scheduleApi: api }));
vi.mock('@ant-design/icons-vue', () => ({ SearchOutlined: () => null }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('amount') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup: (_, { slots, attrs }) => () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: attrs.onClose })] : []),
  }),
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('selector') }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  Modal: { confirm: vi.fn() },
  message: { success: vi.fn(), warning: vi.fn() },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: () => true,
    canEditField: (resource: string, field: string) => !denied.has(resource + '.' + field),
  }),
}));

const denied = reactive(new Set<string>());
let dispose: () => void;
afterEach(() => {
  dispose?.();
  denied.clear();
  vi.clearAllMocks();
});

const antTable = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => {
      const cols = attrs.columns as { dataIndex: string }[];
      return h('table', attrs, [
        ...cols.flatMap((column) => slots.headerCell?.({ column }) ?? []),
        ...(attrs.dataSource as object[]).map((record) =>
          h('row', {}, cols.flatMap((column) => slots.bodyCell?.({ column, record }) ?? []))
        ),
      ]);
    };
  },
});

const firstId = '90071992547409930';
const secondId = '90071992547409931';
async function mount() {
  const root = node('root');
  const app = renderer.createApp(CapacityCalendar);
  for (const tag of ['space', 'button', 'form', 'form-item', 'input-number', 'range-picker', 'alert', 'tag', 'empty', 'modal']) {
    app.component('a-' + tag, container(tag));
  }
  app.component('a-table', antTable);
  const view = app.mount(root) as InstanceType<typeof CapacityCalendar>;
  dispose = () => app.unmount();
  view.showModal();
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type)!.props;
  const header = (field: string) => all(root).find((el) => el.type === 'header' && el.props.field === field)!.props;
  const input = (label: string, value: number | string) => all(root).find((el) => el.props['aria-label'] === label)!.props['onUpdate:value'](value);
  const select = async (...dates: string[]) => {
    find('table')['row-selection'].onChange(dates);
    await settle();
  };
  const pick = all(root).filter((el) => el.type === 'selector');
  pick[0].props['onUpdate:value']('11');
  await settle();
  pick[1].props['onUpdate:value']('22');
  await settle();
  const first = find('form').model.dates[0];
  const second = dayjs(first).add(1, 'day').format('YYYY-MM-DD');
  const occupied = dayjs(first).add(2, 'day').format('YYYY-MM-DD');
  api.capacities.mockResolvedValue({ data: [
    { bizDate: first, occupied: '0', capacity: '8', working: true, id: firstId, version: 4 },
    { bizDate: second, occupied: '0', capacity: '6', working: false, id: secondId, version: 9 },
    { bizDate: occupied, occupied: '2', capacity: '3', working: true, id: '3', version: 2 },
  ] });
  await find('form').onFinish();
  await settle();
  return { first, second, occupied, root, find, header, select, input };
}

it('产能日历区分真实零加班、只有合计和没有工时记录的日期', async () => {
  const { first, second, occupied, root, find } = await mount();
  api.capacities.mockResolvedValueOnce({ data: [
    { bizDate: first, working: true, occupied: '0', laborHours: { total: '87.50', regular: '87.50', extra: '0.00' } },
    { bizDate: second, working: true, occupied: '0', laborHours: { total: '22.25' } },
    { bizDate: occupied, working: true, occupied: '1' },
  ] });
  await find('form').onFinish();
  await settle();
  const rows = all(root).filter((item) => item.type === 'row').map((item) => content(item));
  expect(rows.some((text) => text.includes('87.5') && text.includes('已拆分'))).toBe(true);
  expect(rows.some((text) => text.includes('22.25') && text.includes('仅合计'))).toBe(true);
  expect(rows.some((text) => text.includes('无完整工时'))).toBe(true);
});

it('筛掉已选日期后批量填入只覆盖仍匹配的日期，手动修改的隐藏草稿单独提示并正常保存', async () => {
  const { first, second, occupied, root, find, header, select, input } = await mount();
  input(second + ' 产能', '42');
  await select(first, second, occupied);
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([first, second]);
  header('capacity').onSort();
  await settle();
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([first, second]);
  header('working').onFilter('工作');
  await settle();
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([first]);
  expect(content(root)).toContain('当前筛选隐藏了 1 天已修改的产能');
  await select(first, second, occupied);
  input('批量日产能', '0');
  await settle();
  await click(root, '填入所选（1）');
  expect(find('panel').draft.capacity).toEqual({ [first]: '0', [second]: '42' });
  await click(root, '清除筛选与排序');
  expect(content(root)).not.toContain('当前筛选隐藏了');
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([first]);
  api.saveCapacity.mockResolvedValue({ data: 2 });
  api.capacities.mockResolvedValueOnce({ data: [
    { bizDate: first, occupied: '0', capacity: '0', working: true, id: firstId, version: 6 },
    { bizDate: second, occupied: '0', capacity: '42', working: false, id: secondId, version: 12 },
    { bizDate: occupied, occupied: '2', capacity: '3', working: true, id: '3', version: 2 },
  ] });
  await click(root, '保存（2 天）');
  expect(api.saveCapacity).toHaveBeenCalledWith({ factoryId: '11', lineId: '22', days: [
    { id: firstId, version: 4, bizDate: first, capacity: '0' },
    { id: secondId, version: 9, bizDate: second, capacity: '42' },
  ] });
  expect(find('panel').open).toBe(true);
  expect(find('panel').dirty).toBe(false);
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([first]);
  input(first + ' 产能', '4');
  await settle();
  api.capacities.mockRejectedValueOnce({ response: { status: 403 } });
  await click(root, '保存（1 天）');
  expect(api.saveCapacity).toHaveBeenLastCalledWith({ factoryId: '11', lineId: '22', days: [
    { id: firstId, version: 6, bizDate: first, capacity: '4' },
  ] });
  expect(find('panel').open).toBe(true);
  expect(find('panel')['save-changes']).toBeUndefined();
  expect(find('alert').message).toContain('已保存');
});

it('工时模式只提交仍在筛选范围中的日期，空集和撤权不会发请求', async () => {
  const { first, second, occupied, root, find, header, select, input } = await mount();
  await click(root, '按工时设置');
  input('排班人数', 3);
  input('人均小时', '8');
  input('单件分钟', '12.5');
  await select(first, second, occupied);
  header('bizDate').onFilter('无结果');
  await settle();
  const save = () => all(root).find((el) => el.type === 'button' && content(el).includes('保存'))!.props;
  expect(save().disabled).toBe(true);
  await save().onClick();
  expect(api.workloads).not.toHaveBeenCalled();
  await click(root, '清除筛选与排序');
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([]);
  await select(first, second, occupied);
  header('bizDate').onFilter(second);
  await settle();
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([second]);
  denied.add('supplySchedule.minutesPerPiece');
  await save().onClick();
  expect(api.workloads).not.toHaveBeenCalled();
  denied.clear();
  await settle();
  api.workloads.mockResolvedValue({ data: 1 });
  api.capacities.mockResolvedValueOnce({ data: [
    { bizDate: first, occupied: '0', capacity: '8', working: true, id: firstId, version: 4 },
    { bizDate: second, occupied: '0', capacity: '115', working: false, id: secondId, version: 11, workers: 3, shiftHours: '8', minutesPerPiece: '12.5' },
    { bizDate: occupied, occupied: '2', capacity: '3', working: true, id: '3', version: 2 },
  ] });
  await click(root, '保存（1 天）');
  expect(api.workloads).toHaveBeenCalledWith({ factoryId: '11', lineId: '22', days: [
    { id: secondId, version: 9, bizDate: second, workers: 3, shiftHours: '8', minutesPerPiece: '12.5' },
  ] });
  expect(find('panel').open).toBe(true);
  expect(find('panel').dirty).toBe(false);
  expect(find('table')['row-selection'].selectedRowKeys).toEqual([second]);
  expect(save().disabled).toBe(true);
  input('排班人数', 4);
  await settle();
  expect(find('panel').dirty).toBe(true);
});

it('调整记录和排产日期不被个人设置隐藏，撤销日志权限后移除记录列', async () => {
  const { first, root, find } = await mount();
  const column = (key: string) => find('table').columns.find((col: { dataIndex: string }) => col.dataIndex === key);
  expect(column('history')).toMatchObject({ configurable: false, headerQuery: false });
  expect(column('bizDate').configurable).toBe(false);
  api.history.mockResolvedValue({ data: [] });
  const open = all(root).find((el) => el.props['aria-label'] === '查看 ' + first + ' 调整记录')!.props.onClick;
  await open();
  expect(api.history).toHaveBeenCalledWith({ factoryId: '11', lineId: '22', bizDate: first });
  denied.add('support:dataChangeLog:query');
  await settle();
  expect(column('history')).toBeUndefined();
  await open();
  expect(api.history).toHaveBeenCalledTimes(1);
});
