import { expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';

const api = vi.hoisted(() => ({ month: vi.fn() }));
vi.mock('/@/api/business/attendance/record/record-api', () => ({ attendanceApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: () => true,
    canViewField: (_resource: string, key: string) => key !== 'salary',
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) }, message: { warning: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

it('整月授权结果按表头筛选、数字排序和重置，月合计可辨且不因筛选重算', async () => {
  const month = '2027-01';
  const data = [
    { period: month, worked: 111 },
    { period: month + '-01', worked: 11 },
    { period: month + '-31', worked: 100 },
  ];
  api.month.mockResolvedValue({ data });
  const root = node('root');
  const app = renderer.createApp(List);
  for (const tag of ['form', 'row', 'form-item', 'date-picker', 'input-number', 'space', 'button', 'card', 'result']) app.component('a-' + tag, container(tag));
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { attrs, slots }) =>
        () =>
          h(
            'grid',
            attrs,
            (attrs.columns as object[]).map((column) => slots.headerCell?.({ column }))
          ),
    })
  );
  const form = () => all(root).find((el) => el.type === 'form')!.props;
  const result = () => all(root).find((el) => el.type === 'grid')!.props.dataSource;
  const headers = () =>
    all(root)
      .filter((el) => el.type === 'header')
      .map((el) => el.props);
  const header = (key: string) => headers().find((props) => props.field === key)!;
  async function load() {
    Object.assign(form().model, { employeeId: '1001', month });
    await settle();
    await form().onFinish();
    await settle();
  }
  app.mount(root);
  try {
    await load();
    expect(headers().length).toBe(10);
    expect(headers().every((props) => !props.resizeOnly && !props.filterOnly)).toBe(true);
    expect(header('salary')).toBeUndefined();
    header('worked').onSort();
    await settle();
    expect(result().map((row: { worked: number }) => row.worked)).toEqual([11, 100, 111]);
    expect(result()[2].period).toBe(month + ' · 月合计');
    header('period').onFilter('-31');
    await settle();
    expect(result()).toEqual([data[2]]);
    header('worked').onFilter('11');
    await settle();
    expect(result()).toEqual([]);
    expect(api.month).toHaveBeenCalledOnce();
    await click(root, '重置');
    await load();
    expect(result().length).toBe(3);
    expect(result()[0]).toEqual({ period: month + ' · 月合计', worked: 111 });
    expect(data[0].period).toBe(month);
  } finally {
    app.unmount();
  }
});
