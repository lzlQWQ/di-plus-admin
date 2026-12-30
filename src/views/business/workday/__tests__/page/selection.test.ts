import { describe, it, expect, vi, afterEach } from 'vitest';
import { all, click, content, container, node, renderer, settle } from '/@/test-utils/renderer';
import { defineComponent, h, reactive } from 'vue';
import List from '../../list.vue';

const api = vi.hoisted(() => ({ month: vi.fn(), update: vi.fn(), generate: vi.fn(), exportExcel: vi.fn() }));
const grants = reactive(new Set<string>());
vi.mock('/@/api/business/workday/workday-api', () => ({ workdayApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !grants.has(key),
    canViewField: (_module: string, key: string) => !grants.has(key),
    canEditField: (module: string, key: string) => !grants.has(module + '.' + key),
  }),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({ code: 30038 }) }));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), warning: vi.fn() }, theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  __esModule: true,
  default: defineComponent({
    setup: (_, { expose }) => {
      expose({ detail: (_id: string, open: () => unknown) => open() });
      return () => null;
    },
  }),
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    ready: { value: true },
    problem: { value: '' },
    writable: { value: false },
    dirty: { value: false },
    visible: { value: [] },
    patch: { value: {} },
    load: vi.fn(),
    validate: () => true,
    attach: (value: unknown) => value,
    design: { schema: { value: undefined }, actionConfig: vi.fn(), shown: () => true },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: attrs.onClose })] : []),
  }),
}));

const saved = [
  { id: '912345678912345678', version: 0, day: '2027-01-01', kind: 'WORK', remark: '一号' },
  { id: '912345678912345679', version: 7, day: '2027-01-02', kind: 'REST', remark: '二号' },
];
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  grants.clear();
  vi.clearAllMocks();
});
async function mount() {
  api.month.mockResolvedValue({ data: saved });
  const root = node('root');
  const app = renderer.createApp(List);
  app.directive('privilege', {});
  for (const tag of [
    'form',
    'row',
    'form-item',
    'space',
    'button',
    'date-picker',
    'card',
    'radio-group',
    'radio-button',
    'checkbox',
    'checkbox-group',
    'spin',
    'empty',
    'alert',
    'textarea',
    'tag',
    'result',
    'descriptions',
    'descriptions-item',
    'pagination',
  ])
    app.component('a-' + tag, container(tag));
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  const picker = all(root).find((el) => el.type === 'date-picker')!;
  await picker.props.onChange('2027-01', '2027 年 01 月');
  await settle();
  return root;
}
describe('日历工作周维护', () => {
  it('月份以 value-format 为准；勾选多天只提交实际变更，保留各日备注', async () => {
    const root = await mount();
    expect(api.month).toHaveBeenLastCalledWith({ yearMonth: '2027-01' });
    const checks = all(root).filter((el) => el.type === 'checkbox' && el.props['aria-label']);
    expect(checks.length).toBe(2);
    checks.forEach((el) => el.props.onChange());
    await settle();
    await click(root, '批量设置');
    const panel = all(root).find((el) => el.type === 'panel')!;
    const radio = all(panel).find((el) => el.type === 'radio-group')!;
    radio.props['onUpdate:value']('REST');
    await settle();
    const next = [{ ...saved[1] }, { ...saved[0], kind: 'REST', version: 12 }];
    api.month.mockResolvedValueOnce({ data: next });
    api.update.mockResolvedValueOnce({ data: 1 });
    await click(panel, '保存');
    expect(api.update).toHaveBeenCalledExactlyOnceWith([{ id: saved[0].id, version: 0, kind: 'REST' }], undefined);
    expect(panel.props.open).toBe(true);
    expect(panel.props.dirty).toBe(false);
    expect(radio.props.value).toBe('REST');
    radio.props['onUpdate:value']('HOLIDAY');
    await settle();
    api.month.mockResolvedValueOnce({ data: next.map((row) => ({ ...row, kind: 'HOLIDAY', version: 25 })) });
    api.update.mockResolvedValueOnce({ data: 2 });
    await click(panel, '保存');
    expect(api.update).toHaveBeenLastCalledWith([
      { id: saved[0].id, version: 12, kind: 'HOLIDAY' },
      { id: saved[1].id, version: 7, kind: 'HOLIDAY' },
    ], undefined);
    expect(panel.props.dirty).toBe(false);
  });
  it('生成走独立权限，旧备注没有修改权时只允许查看', async () => {
    grants.add('workdayCreate.kind');
    grants.add('workday.remark');
    const root = await mount();
    const button = all(root).find((el) => el.type === 'button' && content(el).trim() === '设置工作周');
    expect(button?.props.disabled).toBe(true);
    const day = all(root).find((el) => el.type === 'button' && el.props.title?.includes('一号'))!;
    day.props.onClick();
    await settle();
    const textarea = all(root).find((el) => el.type === 'textarea')!;
    expect(textarea.props.disabled).toBe(true);
    expect(textarea.props.value).toBe('一号');
  });
  it('不可见的日类型与备注不出现在格内、提示和试算入口', async () => {
    grants.add('kind');
    grants.add('remark');
    const root = await mount();
    const day = all(root).find((el) => el.type === 'button' && el.props.title?.includes('2027-01-01'))!;
    expect(day.props.title).toBe('2027-01-01');
    expect(day.props['aria-label']).toBe('2027-01-01');
    expect(content(root)).not.toContain('一号');
    expect(content(root)).not.toContain('试算工作日');
  });
  it('默认每周一至周五，可指定周六调班，按所选月份提交', async () => {
    const root = await mount();
    await click(root, '设置工作周');
    const panel = all(root).find((el) => el.type === 'panel')!;
    const box = all(panel).find((el) => el.type === 'checkbox-group')!;
    expect(box.props.value).toEqual([1, 2, 3, 4, 5]);
    box.props['onUpdate:value']([1, 2, 3, 4, 5, 6]);
    await settle();
    api.generate.mockResolvedValueOnce({ data: 29 });
    await click(panel, '设置工作周');
    expect(api.generate).toHaveBeenCalledExactlyOnceWith({ yearMonth: '2027-01', weekdays: [1, 2, 3, 4, 5, 6] });
    expect(panel.props.open).toBe(true);
    expect(panel.props.dirty).toBe(false);
    expect(panel.props['save-changes']).toBeUndefined();
    expect(box.props.disabled).toBe(true);
  });
});

it('日历已更新但月份回读丢失原日期时提示并锁定，不能重新提交', async () => {
  const root = await mount();
  all(root).find((el) => el.type === 'button' && el.props.title?.includes('一号'))!.props.onClick();
  await settle();
  const panel = all(root).find((el) => el.type === 'panel')!;
  all(panel).find((el) => el.type === 'textarea')!.props['onUpdate:value']('调整');
  await settle();
  api.update.mockResolvedValueOnce({ data: 1 });
  api.month.mockResolvedValueOnce({ data: [saved[1]] });
  const save = panel.props['save-changes'];
  expect(await save()).toBe(false);
  await settle();
  expect(panel.props.open).toBe(true);
  expect(panel.props['save-changes']).toBeUndefined();
  expect(all(panel).some((el) => el.props.message?.includes('已保存'))).toBe(true);
  await save();
  expect(api.update).toHaveBeenCalledOnce();
});
