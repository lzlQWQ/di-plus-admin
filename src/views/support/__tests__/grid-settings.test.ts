import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import { applyPageSettings, PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { platform } from '/@/api/system/open-api';
import OpenPlatform from '../../system/openapi/list.vue';

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (permission: string) => permission === 'open:app:logs',
    canViewField: (resource: string, key: string) => resource === 'openCall' && ['requestId', 'duration'].includes(key),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/api/system/open-api', () => ({
  platform: { logs: vi.fn(async () => ({ data: { list: [], total: 210 } })) },
  appLabels: {},
  logLabels: { requestId: '请求 ID', duration: '耗时' },
}));
vi.mock('/@/components/support/table-operator/index.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('operator') }));
vi.mock('/@/components/framework/record-list/record-table.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('grid') }));
vi.mock('../../system/openapi/form.vue', () => ({ default: {} }));
vi.mock('../../system/openapi/components/endpoint-list.vue', () => ({ default: {} }));

describe('系统及支撑表头与个人列偏好', () => {
  it.each([
    ['support/cache', 'SUPPORT.CACHE'],
    ['support/data-change-log', 'SUPPORT.DATA_CHANGE_LOG'],
    ['support/error-log', 'SUPPORT.ERROR_LOG'],
    ['support/feedback', 'SUPPORT.FEEDBACK'],
    ['support/level3protect/data-masking', 'SUPPORT.DATA_MASKING'],
    ['support/reload/result', 'SUPPORT.RELOAD_RESULT'],
    ['support/serial-number/record', 'SUPPORT.SERIAL_NUMBER_RECORD'],
    ['system/openapi', 'SYSTEM.OPEN_APP'],
    ['system/openapi', 'SYSTEM.OPEN_CALL'],
    ['system/webhook', 'SYSTEM.WEBHOOK'],
  ])('%s 使用独立的 %s 偏好，不与其他表共享', (page, key) => {
    const file = readFileSync(`src/views/${page}/list.vue`, 'utf8');
    const [group, name] = key.split('.');
    const entries = Object.values(TABLE_ID_CONST).flatMap((part) => Object.entries(part));
    const id = (TABLE_ID_CONST[group as keyof typeof TABLE_ID_CONST] as Record<string, number>)[name];
    expect(entries.filter(([, value]) => value === id)).toEqual([[name, id]]);
    expect(file).toContain(`:table-id="TABLE_ID_CONST.${key}"`);
    expect(file.match(/<TableOperator\b/g)?.length).toBe(file.match(/<RecordTable\b/g)?.length);
  });

  function createLogs() {
    const root = node('root');
    const app = renderer.createApp(OpenPlatform);
    for (const tag of ['a-alert', 'a-tabs', 'a-tab-pane', 'a-input', 'a-select', 'a-button', 'a-pagination', 'a-tag', 'a-space', 'a-radio-group', 'a-radio-button']) {
      app.component(tag, container(tag));
    }
    return { app, root };
  }

  it('调用日志只使用公司允许且不超过 100 条的分页选项，配置无交集时提示并停止请求', async () => {
    const previous = { defaultSize: PAGE_SIZE, options: PAGE_SIZE_OPTIONS.map(Number) };
    const { app, root } = createLogs();
    vi.mocked(platform.logs).mockClear();
    try {
      applyPageSettings({ defaultSize: 200, options: [20, 70, 200] });
      app.mount(root);
      await settle();
      expect(platform.logs).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, pageSize: 70 }));
      expect(all(root).find((el) => el.type === 'a-pagination')!.props['page-size-options']).toEqual(['20', '70']);
      applyPageSettings({ defaultSize: 200, options: [200] });
      await settle();
      expect(platform.logs).toHaveBeenCalledTimes(1);
      expect(all(root).some((el) => el.type === 'a-alert')).toBe(true);
      applyPageSettings({ defaultSize: 20, options: [20, 100] });
      await settle();
      expect(platform.logs).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, pageSize: 20 }));
    } finally {
      app.unmount();
      applyPageSettings(previous);
    }
  });

  it('日志只给列设置传入可读字段，翻页后的表头条件发给服务端，重置返回第一页', async () => {
    const { app, root } = createLogs();
    app.mount(root);
    try {
      await settle();
      const get = (type: string) => all(root).find((item) => item.type === type)!.props;
      expect(get('operator')['model-value'].map((column: { dataIndex: string }) => column.dataIndex)).toEqual(['requestId', 'duration']);
      const form = get('grid').query;
      const pageSize = form.pageSize;
      form.pageNum = 3;
      form.headerFilters = [{ field: 'requestId', value: 'demo_%' }];
      form.headerSort = { field: 'duration', asc: false };
      get('grid').onQueryChange();
      await settle();
      expect(platform.logs).toHaveBeenLastCalledWith(
        expect.objectContaining({ pageNum: 1, pageSize, headerFilters: form.headerFilters, headerSort: form.headerSort })
      );
      form.pageNum = 4;
      await click(root, '重置');
      expect(platform.logs).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, pageSize, headerFilters: [], headerSort: undefined }));
    } finally {
      app.unmount();
    }
  });
});
