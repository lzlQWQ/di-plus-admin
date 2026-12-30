import { describe, it, expect, vi, afterEach } from 'vitest';
import { reactive } from 'vue';
import { click, content, container, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';

const api = vi.hoisted(() => ({ page: vi.fn(), download: vi.fn() }));
const denied = reactive(new Set<string>());
const route = reactive({ path: '/business/supply/schedule/list', query: {} as Record<string, string | undefined> });
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace: vi.fn((next: typeof route) => Object.assign(route, next)) }),
}));
vi.mock('/@/api/business/supply/schedule/schedule-api', () => ({ scheduleApi: { exportExcel: api.download } }));
vi.mock('/@/api/business/supply/supply-api', () => ({ supplyApi: () => ({ page: api.page }) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (code: string, key: string) => !denied.has(code + '.' + key),
    canEditField: () => true,
  }),
}));
vi.mock('@ant-design/icons-vue', () => ({
  CloseOutlined: () => null,
  SearchOutlined: () => null,
  ReloadOutlined: () => null,
  LockOutlined: () => null,
  UnlockOutlined: () => null,
  PlusOutlined: () => null,
}));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/supply/list.vue', () => ({ default: () => null }));
vi.mock('../form.vue', () => ({ default: () => null }));
vi.mock('../components/capacity-calendar.vue', () => ({ default: () => null }));
vi.mock('../components/schedule-board.vue', () => ({ default: () => null }));
vi.mock('../components/macro-plan.vue', () => ({ default: () => null }));
vi.mock('ant-design-vue', () => ({
  message: { warning: vi.fn(), success: vi.fn() },
  Modal: { confirm: vi.fn() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  denied.clear();
  vi.clearAllMocks();
});
async function mount(orderId: string) {
  route.query = { orderId };
  api.page.mockResolvedValue({ data: { list: [], total: 0 } });
  const root = node('root');
  const app = renderer.createApp(List);
  app.directive('privilege', {});
  for (const name of ['form', 'form-item', 'row', 'button', 'input', 'space', 'card', 'pagination', 'range-picker', 'alert', 'tag', 'modal'])
    app.component('a-' + name, container(name));
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  return root;
}
describe('订单进度跳转生产排产', () => {
  it('仅查所选订单，切换后导出最新结果，手动清除才查全部', async () => {
    const root = await mount('90071992547409931');
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ orderId: '90071992547409931' }));
    route.query.orderId = '123';
    await settle();
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ orderId: '123' }));
    await click(root, '导出');
    expect(api.download).toHaveBeenCalledWith(expect.objectContaining({ orderId: '123' }));
    await click(root, '仅看所选生产订单');
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ orderId: undefined }));
    expect(content(root)).not.toContain('仅看所选生产订单');
  });
  it('来源无权时不退化为查询全部，撤回权限后不可导出旧结果', async () => {
    denied.add('supplySchedule.productionId');
    const root = await mount('901');
    expect(api.page).not.toHaveBeenCalled();
    expect(content(root)).toContain('订单不可用');
    denied.clear();
    await settle();
    expect(api.page).toHaveBeenCalledTimes(1);
    denied.add('product:item:query');
    await settle();
    expect(api.page).toHaveBeenCalledTimes(1);
    expect(content(root)).toContain('订单不可用');
  });
});
