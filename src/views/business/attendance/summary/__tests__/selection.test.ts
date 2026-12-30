import { expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';

const api = vi.hoisted(() => ({ month: vi.fn(), salary: vi.fn(), freeze: vi.fn(), release: vi.fn(), confirm: vi.fn(), frozenVisible: false, salaryVisible: false }));
vi.mock('/@/api/business/attendance/record/record-api', () => ({ attendanceApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: () => true,
    canViewField: (_resource: string, key: string) => (key !== 'salary' || api.salaryVisible) && (key !== 'frozen' || api.frozenVisible),
  }),
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { warning: vi.fn(), success: vi.fn() },
  Modal: { confirm: api.confirm },
}));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const month = '2027-01';
function mount(frozenVisible = false, salaryVisible = false) {
  api.frozenVisible = frozenVisible;
  api.salaryVisible = salaryVisible;
  vi.clearAllMocks();
  const root = node('root');
  const app = renderer.createApp(List);
  for (const tag of ['form', 'row', 'form-item', 'date-picker', 'input-number', 'space', 'button', 'card', 'result', 'spin']) app.component('a-' + tag, container(tag));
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
  const grid = () => all(root).find((el) => el.type === 'grid')!.props;
  const result = () => grid().dataSource;
  async function select(index: number) {
    grid()['custom-row'](result()[index], index).onClick({ target: { closest: () => null }, detail: 1 });
    await settle();
  }
  const disabled = (label: string) => all(root).find((item) => item.props.onClick && content(item).trim() === label)!.props.disabled;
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
  return { app, root, form, result, headers, header, load, select, disabled };
}

it('工资试算后在表格左上方展示月合计，保留零值，时薪改变后清空', async () => {
  api.salary.mockResolvedValue({ data: [{ period: month, salary: '0.00' }] });
  const { app, root, form } = mount(false, true);
  try {
    Object.assign(form().model, { employeeId: '1001', month, hourlyRate: '25.50', overtimeRate: '35' });
    await settle();
    await click(root, '工资试算');
    await settle();
    expect(content(root)).toContain('月试算工资 0');
    expect(api.salary).toHaveBeenCalledWith({ employeeId: '1001', month, hourlyRate: '25.50', overtimeRate: '35' });
    form().model.hourlyRate = '27';
    await settle();
    expect(content(root)).not.toContain('月试算工资');
  } finally {
    app.unmount();
  }
});

it('整月授权结果按表头筛选、数字排序和重置，月合计可辨且不因筛选重算', async () => {
  const data = [
    { period: month, worked: 111, salary: '590.50' },
    { period: month + '-01', worked: 11 },
    { period: month + '-31', worked: 100 },
  ];
  api.month.mockResolvedValue({ data });
  const { app, root, result, headers, header, load } = mount();
  try {
    await load();
    expect(content(root)).not.toContain('月试算工资');
    expect(headers().length).toBe(10);
    expect(headers().every((props) => !props.resizeOnly && !props.filterOnly)).toBe(true);
    expect(header('salary')).toBeUndefined();
    expect(header('frozen')).toBeUndefined();
    expect(content(root)).not.toContain('解冻');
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
    expect(result()[0]).toEqual({ ...data[0], period: month + ' · 月合计' });
    expect(data[0].period).toBe(month);
  } finally {
    app.unmount();
  }
});

it('冻结日明细使用初始版本，月解冻传原月份，冻结月不可改日，缺少来源校验信息禁止办理', async () => {
  const day = month + '-03';
  const data = [
    { period: month, frozen: false, version: 0, revision: 'original' },
    { period: day, frozen: false, version: 0, revision: 'day' },
    { period: month + '-04', frozen: false, version: 0 },
  ];
  api.month.mockResolvedValue({ data });
  api.confirm.mockReturnValue({ destroy: vi.fn() });
  const { app, root, load, select, disabled } = mount(true);
  try {
    await load();
    expect(disabled('冻结')).toBe(true);
    await select(2);
    expect(disabled('冻结')).toBe(true);
    await select(1);
    await click(root, '冻结');
    expect(api.freeze).not.toHaveBeenCalled();
    api.month.mockResolvedValue({ data: [{ period: month, frozen: true, version: 4, revision: 'locked' }, { ...data[1], frozen: true }] });
    await api.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(api.freeze).toHaveBeenCalledWith({ employeeId: '1001', period: day, version: 0, revision: 'day' });
    expect(api.month).toHaveBeenCalledTimes(2);
    await select(1);
    expect(disabled('解冻')).toBe(true);
    await select(0);
    await click(root, '解冻');
    await api.confirm.mock.calls[1][0].onOk();
    expect(api.release).toHaveBeenCalledWith({ employeeId: '1001', period: month, version: 4, revision: 'locked' });
  } finally {
    app.unmount();
  }
});

it('切换员工后清除选择并阻止旧确认窗口写入', async () => {
  api.month.mockResolvedValue({ data: [{ period: month, frozen: false, version: 2, revision: 'fresh' }] });
  const destroy = vi.fn();
  api.confirm.mockReturnValue({ destroy });
  const { app, root, load, select, form, result } = mount(true);
  try {
    await load();
    await select(0);
    await click(root, '冻结');
    form().model.employeeId = '1002';
    await settle();
    expect(destroy).toHaveBeenCalledOnce();
    await api.confirm.mock.calls[0][0].onOk();
    expect(result()).toEqual([]);
    expect(api.freeze).not.toHaveBeenCalled();
  } finally {
    app.unmount();
  }
});
