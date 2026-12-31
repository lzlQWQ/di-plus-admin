import { afterEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { postRequest } from '/@/lib/axios';
import SchedulePlan from '../schedule-plan.vue';
import ReviewEvidence from '../review-evidence.vue';
import SampleField from '../field.vue';

vi.mock('/@/lib/axios', () => ({ postRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
const calendar = vi.hoisted(() => ({ allowed: true, schedule: false }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => key === 'basic:workday:query' || (key === 'sample:schedule:query' && calendar.schedule),
    canViewField: (module: string, field: string) => module === 'workday' && (field === 'day' || calendar.allowed),
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() } }));
vi.mock('/@/components/framework/record-list/record-table.vue', async () => {
  const { container } = await import('/@/test-utils/renderer');
  return { default: container('table') };
});
vi.mock('/@/components/business/product/product-photo.vue', async () => {
  const { container } = await import('/@/test-utils/renderer');
  return { default: container('photo') };
});
const lookup = vi.hoisted(() => vi.fn());
vi.mock('/@/components/system/common-select/loaders', () => ({
  COMMON_SELECT_LOADER_MAP: { sampleRepair: lookup },
  excludeOptions: (options: unknown[]) => options,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.clearAllMocks();
  calendar.allowed = true;
  calendar.schedule = false;
});
function mount(component: typeof ReviewEvidence | typeof SchedulePlan | typeof SampleField, props: Record<string, unknown>) {
  const root = node('root');
  const app = renderer.createApp(component, props);
  for (const name of ['button', 'modal', 'empty', 'input', 'textarea', 'input-number', 'date-picker', 'select', 'popover', 'radio-group', 'radio-button'])
    app.component('a-' + name, container(name));
  app.mount(root);
  cleanups.push(() => app.unmount());
  return { root, find: (name: string) => all(root).find((it) => it.type === name)! };
}

describe('返修操作', () => {
  it('补图可以独立授权，换副图不清除主图批注，并等待所有上传结束再应用', async () => {
    const row = { reviewImageId: '123', annotation: '不可见', reviewImage2Id: '12', reviewImage2: { id: '12' } };
    const onApply = vi.fn();
    const permission = (key: string) => ['reviewImage2Id', 'reviewImage4Id'].includes(key);
    const { root } = mount(ReviewEvidence, { row, disabled: false, write: permission, view: permission, onApply });
    await click(root, '编辑批注');
    const photos = all(root).filter((item) => item.type === 'photo');
    expect(photos).toHaveLength(2);
    expect(content(root)).not.toContain('不可见');
    expect(content(root)).not.toContain('评审图片3');
    photos[0].props.onPending(true);
    photos[1].props.onPending(true);
    photos[0].props.onChange({ id: '14' });
    photos[0].props.onPending(false);
    await settle();
    expect(all(root).find((item) => item.props.onClick && content(item) === '应用到明细')?.props.disabled).toBe(true);
    expect(onApply).not.toHaveBeenCalled();
    photos[1].props.onPending(false);
    await settle();
    await click(root, '应用到明细');
    expect(onApply).toHaveBeenCalledWith({ reviewImage2Id: '14', reviewImage2: { id: '14' } });
    expect(row.reviewImage2Id).toBe('12');
  });
  it('点击图片记录百分比，应用前不会改原明细', async () => {
    const row = { reviewImageId: '123', reviewImage: { id: '123', fileUrl: 'example.jpg' } };
    const onApply = vi.fn();
    const { root, find } = mount(ReviewEvidence, { row, disabled: false, write: () => true, view: () => true, onApply });
    await click(root, '编辑批注');
    find('img').props.onClick({
      clientX: 30,
      clientY: 12,
      currentTarget: { getBoundingClientRect: () => ({ left: 10, top: 12, width: 50, height: 100 }) },
    });
    await click(root, '应用到明细');
    expect(onApply).not.toHaveBeenCalled();
    find('textarea').props['onUpdate:value']('袖口偏短');
    await click(root, '应用到明细');
    expect(onApply).toHaveBeenCalledWith({ pointX: '40', pointY: '0', annotation: '袖口偏短' });
    expect(row).not.toHaveProperty('pointX');
  });
  it('只读列无图片写入、无越权批注信息', async () => {
    const row = { reviewImageId: '123', reviewImage: { id: '123', fileUrl: 'example.jpg' }, pointX: '23', pointY: '40', annotation: '无权内容' };
    const { root, find } = mount(ReviewEvidence, { row, disabled: true, write: () => false, view: (key: string) => key === 'reviewImageId' });
    await click(root, '查看图注');
    expect(content(root)).not.toContain('无权内容');
    expect(find('textarea')).toBeUndefined();
    expect(find('input')).toBeUndefined();
    expect(content(root)).not.toContain('应用到明细');
    expect(find('img').props.src).toBe('example.jpg');
  });
  it('试排只预览，修改起排日期后必须再试排', async () => {
    const draft = { sourceId: '1', date: '2026-12-30', lines: [{ employeeId: '11', nodeId: '12' }] };
    const onApply = vi.fn();
    const { root, find } = mount(SchedulePlan, { draft, disabled: false, onApply });
    const data = [{ startDate: '2027-01-01', endDate: '2027-01-01' }];
    vi.mocked(postRequest).mockResolvedValue({ data } as unknown as Awaited<ReturnType<typeof postRequest>>);
    await click(root, '自动排程');
    await click(root, '试排');
    expect(onApply).not.toHaveBeenCalled();
    find('date-picker').props['onUpdate:value']('2027-01-01');
    await settle();
    expect(all(root).find((item) => item.type === 'button' && content(item) === '应用到明细')?.props.disabled).toBe(true);
    await click(root, '试排');
    await click(root, '应用到明细');
    expect(onApply).toHaveBeenCalledWith(data);
    expect(draft.lines[0]).not.toHaveProperty('startDate');
  });
  it('工作日试排切换口径即失效，日类型不可见时不显示切换入口', async () => {
    const draft = { sourceId: '1', date: '2027-01-01', lines: [{ employeeId: '11', nodeId: '12' }] };
    const { root, find } = mount(SchedulePlan, { draft, disabled: false });
    const data = [{ startDate: '2027-01-04', endDate: '2027-01-04' }];
    vi.mocked(postRequest).mockResolvedValue({ data } as unknown as Awaited<ReturnType<typeof postRequest>>);
    await click(root, '自动排程');
    find('radio-group').props['onUpdate:value'](true);
    await click(root, '试排');
    expect(postRequest).toHaveBeenCalledWith('/admin/sample/schedule/plans', expect.objectContaining({ useWorkday: true }));
    find('radio-group').props['onUpdate:value'](false);
    await settle();
    expect(all(root).find((item) => item.type === 'button' && content(item) === '应用到明细')?.props.disabled).toBe(true);
    calendar.allowed = false;
    const limited = mount(SchedulePlan, { draft, disabled: false });
    await click(limited.root, '自动排程');
    expect(limited.find('radio-group')).toBeUndefined();
  });
  it('无排期查询权限时不能展开或加载返修行', async () => {
    const onChange = vi.fn();
    const { find } = mount(SampleField, { kind: 'schedule', row: {}, field: 'repairLineId', label: '返修意见', parent: '12', onChange });
    await settle();
    expect(find('select').props.disabled).toBe(true);
    find('select').props.onDropdownVisibleChange(true);
    await settle();
    expect(lookup).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
  it('大批量带入的返修行按需查询，选择同时带入字符串关联键与可见名称', async () => {
    calendar.schedule = true;
    const onChange = vi.fn();
    lookup.mockResolvedValueOnce([{ value: '9012381238123812351', label: '左袖 · 偏短' }]);
    const { find } = mount(SampleField, { kind: 'schedule', row: {}, field: 'repairLineId', label: '返修意见', parent: '12', onChange });
    await settle();
    expect(lookup).not.toHaveBeenCalled();
    find('select').props.onDropdownVisibleChange(true);
    await settle();
    expect(lookup).toHaveBeenCalledWith(expect.objectContaining({ repairField: 'repairLineId', repairParent: '12' }));
    expect(find('select').props.options).toEqual([{ value: '9012381238123812351', label: '左袖 · 偏短' }]);
    find('select').props.onChange('9012381238123812351');
    expect(onChange).toHaveBeenCalledWith('9012381238123812351', '左袖 · 偏短');
  });
});
