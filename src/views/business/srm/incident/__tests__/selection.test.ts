import { afterEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import IncidentList from '/@/views/business/srm/incident/list.vue';
import MigrationList from '/@/views/business/srm/migration/list.vue';
import { canRetry } from '/@/api/business/srm/incident/incident-model';

const denied = reactive(new Set<string>());
const page = vi.hoisted(() => vi.fn());
vi.mock('/@/api/business/srm/migration/migration-api', () => ({ migrationApi: { page } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: () => false,
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/enum-tag/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/archive-tab-bar.vue', () => ({ default: container('sections') }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/srm/migration/form.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/srm/review/list.vue', () => ({ default: container('review') }));
vi.mock('/@/views/business/srm/relation/list.vue', () => ({ default: container('relation') }));
vi.mock('/@/views/business/srm/selection/list.vue', () => ({ default: container('selection') }));

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  denied.clear();
});
async function mount(migration = false) {
  page.mockResolvedValue({ data: { list: [], total: 0 } });
  const app = migration ? renderer.createApp(MigrationList, { failedOnly: true }) : renderer.createApp(IncidentList);
  for (const tag of ['tag', 'tabs', 'tab-pane', 'form', 'form-item', 'row', 'input', 'button', 'space', 'result', 'alert', 'pagination'])
    app.component('a-' + tag, container(tag));
  const root = node('root');
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  return root;
}
describe('自动化异常中心', () => {
  it('进入只显示授权来源，撤销中心权限后所有来源页签关闭', async () => {
    denied.add('srmReview.unclaimed');
    denied.add('srm:relation:query');
    denied.add('srm:selection:query');
    const root = await mount();
    const tabs = () => all(root).find((entry) => entry.type === 'sections')?.props.tabs ?? [];
    expect(tabs()).toEqual(['评估提醒失败', '迁移与对账异常']);
    expect(canRetry('noticeFailed')).toBe(false);
    denied.add('srm:incident:query');
    await settle();
    expect(tabs()).toEqual([]);
    expect(page).not.toHaveBeenCalled();
  });
  it('重置和翻页仍只查失败批次，撤销异常行数权限后停查', async () => {
    const root = await mount(true);
    expect(content(root)).not.toContain('新建预检');
    await click(root, '重置');
    const pagination = all(root).find((entry) => entry.type === 'pagination')!.props;
    await pagination.onChange(2, pagination['page-size']);
    expect(page).toHaveBeenCalledTimes(3);
    expect(page.mock.calls.every(([params]) => params.failedOnly)).toBe(true);
    denied.add('srmMigration.failCount');
    await settle();
    expect(page).toHaveBeenCalledTimes(3);
    expect(all(root).some((entry) => entry.type === 'table')).toBe(false);
  });
});
