vi.mock('/@/components/framework/record-panel/index.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('record-panel') }));
import { afterEach, describe, expect, it, vi } from 'vitest';
import Log from '../index.vue';
import { renderer, node, settle } from '/@/test-utils/renderer';
const query = vi.hoisted(() => vi.fn().mockResolvedValue({ data: { list: [], total: 0 } }));
vi.mock('/@/api/support/data-change-log-api', () => ({ dataChangeLogApi: { queryPage: query } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
let close: () => void = () => {};
afterEach(() => {
  close();
  query.mockClear();
});
describe('审计主键传参', () => {
  it.each(['90071992547409999', 123])('查询保持主键原始精度与旧数字用法：%s', async (id) => {
    const app = renderer.createApp(Log, { targetDataId: id, businessType: 11 });
    app.config.warnHandler = () => {};
    app.mount(node('root'));
    close = () => app.unmount();
    await settle();
    expect(query).toHaveBeenCalledWith(expect.objectContaining({ targetDataId: id, businessType: 11 }));
  });
});

import Timeline from '../data-change-log-timeline.vue';
import { all, content, container } from '/@/test-utils/renderer';
import { showTableTotal } from '/@/constants/common-const';

it('重置保留每页条数和父记录范围，分页与比对宽度使用统一规范', async () => {
  const app = renderer.createApp(Log, { targetDataId: '90071992547409999', businessType: 11 });
  app.config.warnHandler = () => {};
  for (const name of ['a-form', 'a-row', 'a-form-item', 'a-button-group', 'a-button', 'a-card', 'a-spin', 'a-modal']) {
    app.component(name, container(name));
  }
  const root = node('root');
  app.mount(root);
  close = () => app.unmount();
  await settle();
  const pagination = all(root).find((item) => item.type === 'a-pagination')!;
  expect(pagination.props['show-total']).toBe(showTableTotal);
  expect(pagination.parent?.props.class).toBe('query-table-page');
  pagination.props['onUpdate:pageSize'](50);
  pagination.props['onUpdate:current'](3);
  const input = all(root).find((item) => item.type === 'a-input')!;
  input.props['onUpdate:value']('关键词');
  await settle();
  await all(root)
    .find((item) => item.type === 'a-button' && content(item).trim() === '重置')!
    .props.onClick();
  await settle();
  expect(query).toHaveBeenLastCalledWith(
    expect.objectContaining({ pageNum: 1, pageSize: 50, keywords: undefined, targetDataId: '90071992547409999', businessType: 11 })
  );
  expect(all(root).find((item) => item.type === 'record-panel')!.props.title).toBe('数据比对');
});

it('结构化安全差异和旧原文均能打开查看修改，没有差异不显示入口', async () => {
  const records = [
    { id: '90071992547409999', changeDetail: { fields: [{ field: 'enabled', before: 1, after: 0 }] } },
    { id: '2', beforeData: '旧记录' },
    { id: '3', changeSummary: '仅摘要', changeDetail: null },
  ];
  const showDetail = vi.fn();
  const app = renderer.createApp(Timeline, {
    tableData: records,
    onShowDetail: showDetail,
  });
  app.component('a-timeline', container('timeline'));
  app.component('a-timeline-item', container('item'));
  const root = node('root');
  app.mount(root);
  close = () => app.unmount();
  await settle();
  expect(
    all(root)
      .filter((item) => item.type === 'a')
      .map(content)
  ).toEqual(['（查看修改）', '（查看修改）']);
  const links = all(root).filter((item) => item.type === 'a');
  await links[0].props.onClick();
  await links[1].props.onClick();
  expect(showDetail.mock.calls).toEqual([[records[0]], [records[1]]]);
});
