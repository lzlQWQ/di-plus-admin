import { describe, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import { all, click, content, container, node, renderer, settle } from '/@/test-utils/renderer';
import Suggestion from '/@/components/business/workday/suggestion.vue';
const estimate = vi.hoisted(() => vi.fn());
const allowed = ref(true);
vi.mock('/@/api/business/workday/workday-api', () => ({ workdayApi: { estimate } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: () => true,
    canViewField: (_module: string, key: string) => allowed.value || key !== 'kind',
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
describe('生产排产日历建议', () => {
  it('等待用户选择，忽略旧响应，撤权后移除建议', async () => {
    allowed.value = false;
    const date = ref('2027-01-01');
    const choose = vi.fn();
    const root = node('root');
    let resolve!: (data: unknown) => void;
    estimate
      .mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        })
      )
      .mockResolvedValue({ data: { startDate: '2027-01-04' } });
    const app = renderer.createApp({ setup: () => () => h(Suggestion, { date: date.value, disabled: false, onChoose: choose }) });
    app.component('a-button', container('button'));
    app.mount(root);
    await settle();
    expect(estimate).not.toHaveBeenCalled();
    allowed.value = true;
    await settle();
    expect(estimate).toHaveBeenLastCalledWith('2027-01-01', 1);
    date.value = '2027-01-02';
    await settle();
    resolve({ data: { startDate: '2027-01-05' } });
    await settle();
    expect(content(root)).toContain('2027-01-04');
    expect(choose).not.toHaveBeenCalled();
    await click(root, '改至 2027-01-04');
    expect(choose).toHaveBeenCalledWith('2027-01-04');
    const oldButton = all(root).find((el) => el.type === 'button')!;
    allowed.value = false;
    await settle();
    oldButton.props.onClick();
    expect(choose).toHaveBeenCalledTimes(1);
    expect(content(root)).toBe('');
    app.unmount();
  });
});
