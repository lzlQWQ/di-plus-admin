import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref, type Component } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { idRowKey } from '/@/types/id';
import ErrorLog from '../error-log/list.vue';
import Cache from '../cache/list.vue';
import Messages from '../message/list.vue';
import Receivers from '../message/components/message-receiver-modal.vue';
import LoginFail from '../login-fail/list.vue';
import Reload from '../reload/list.vue';
import Serial from '../serial-number/list.vue';
import Query from '../code-generator/components/form/code-generator-table-config-form-query-field.vue';
import JsonConfig from '../code-generator/components/form/code-generator-json-field-config-modal.vue';

const calls = vi.hoisted(() => ({
  removeCache: vi.fn(), deleteMessage: vi.fn(), unlock: vi.fn(), destroy: vi.fn(), success: vi.fn(),
  confirm: vi.fn(), error: vi.fn(), detail: vi.fn(), queryUsers: vi.fn(),
}));
const state = reactive({ session: 1, denied: '' });
const keys = ['A', 'B', 'C'];
const records = () => keys.map((id) => ({ id, tag: id }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { success: calls.success }, Modal: { confirm: calls.confirm },
}));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => state.session, isCurrentSession: (snapshot: number) => snapshot === state.session, isStaleSessionError: () => false,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: calls.error } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: (value: string) => state.denied !== value, canViewField: () => true, permissionsReady: true }),
}));
vi.mock('/@/api/support/cache-api', () => ({ cacheApi: { queryNames: async () => ({ data: keys }), remove: calls.removeCache } }));
vi.mock('/@/api/support/login-fail-api', () => ({
  loginFailApi: { queryPage: async () => ({ data: { list: records(), total: 3 } }), batchDelete: calls.unlock },
}));
vi.mock('/@/api/support/message-api', () => ({
  messageApi: { queryAdminPage: async () => ({ data: { list: records(), total: 3 } }), delete: calls.deleteMessage },
}));
vi.mock('/@/api/support/reload-api', () => ({ reloadApi: { queryList: async () => ({ data: records() }) } }));
vi.mock('/@/api/system/user-api', () => ({ userApi: { queryPage: calls.queryUsers } }));
vi.mock('/@/api/support/error-log-api', () => ({
  errorLogApi: { queryPage: async () => ({ data: { list: records(), total: 3 } }), queryDetail: calls.detail },
}));
vi.mock('/@/api/support/serial-number-api', () => ({ serialNumberApi: { queryAll: async () => ({ data: records() }) } }));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: container('panel') }));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/framework/record-list/record-preview.vue', () => ({
  default: defineComponent({
    setup: (_, { slots, attrs }) => () => h('preview', attrs, (attrs.list as { previewOpen: boolean }).previewOpen ? slots.children?.() : []),
  }),
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('../reload/form.vue', () => ({ default: container('execute') }));
vi.mock('../reload/result/list.vue', () => ({ default: container('result') }));
vi.mock('../serial-number/form.vue', () => ({ default: container('generate') }));
vi.mock('../serial-number/record/list.vue', () => ({ default: container('history') }));
vi.mock('../message/components/message-send-form.vue', () => ({ default: container('send') }));

let dispose: () => void;
beforeEach(() => {
  vi.clearAllMocks();
  calls.confirm.mockReturnValue({ destroy: calls.destroy });
  state.denied = '';
});
afterEach(() => {
  dispose?.();
  expect(calls.error).not.toHaveBeenCalled();
});

async function mount(page: Component) {
  const app = renderer.createApp(page);
  const root = node('root');
  app.config.globalProperties.$privilege = () => true;
  app.config.globalProperties.$idRowKey = idRowKey;
  app.directive('privilege', {});
  for (const name of ['alert', 'button', 'card', 'empty', 'form', 'form-item', 'input', 'pagination', 'radio-button', 'radio-group',
    'range-picker', 'row', 'select', 'select-option', 'space', 'tag', 'spin', 'descriptions', 'descriptions-item']) app.component('a-' + name, container(name));
  for (const icon of ['DeleteOutlined', 'ReloadOutlined', 'PlusOutlined', 'SearchOutlined', 'DragOutlined', 'DownloadOutlined']) app.component(icon, container('icon'));
  app.component('a-table', defineComponent({
    setup: (_, { attrs, slots }) => () => h('grid', attrs,
      (attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) || [])),
  }));
  const api = app.mount(root) as unknown as { setData: (columns: object[], data: object) => void; showModal: (config: object) => void };
  dispose = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find((item) => item.type === type)!.props;
  const list = () => find('preview').list;
  const grid = () => find('grid');
  const detail = () => all(root).find((item) => item.type === 'button' && content(item).trim() === '详情')!.props;
  const row = (index: number) => (grid().customRow ?? grid()['custom-row'])(grid().dataSource[index], index);
  const check = async (...ids: (string | number)[]) => { grid().rowSelection.onChange(ids); await settle(); };
  return { root, api, grid, list, row, detail, check, find };
}

describe('支撑列表定位和勾选', () => {
  it('收件人跨页保留勾选，页外唯一目标不回退到当前行，双击只浏览本页人员', async () => {
    const { api, root, detail, list, row, grid, find } = await mount(Receivers);
    calls.queryUsers.mockResolvedValueOnce({ data: { list: records(), total: 4 } })
      .mockResolvedValueOnce({ data: { list: [{ id: 'D' }], total: 4 } });
    api.showModal([]);
    await settle();
    row(0).onClick({ detail: 1 });
    grid()['row-selection'].onChange(['B'], [grid().dataSource[1]]);
    await settle();
    await click(root, '详情');
    expect(list().current.id).toBe('B');
    grid()['row-selection'].onChange(['A', 'B'], grid().dataSource.slice(0, 2));
    await settle();
    expect(detail().disabled).toBe(true);
    grid()['row-selection'].onChange(['B'], [grid().dataSource[1]]);
    await find('pagination').onChange(2);
    await settle();
    row(0).onClick({ detail: 1 });
    await settle();
    expect(content(root)).toContain('1 人不在当前页');
    expect(detail().disabled).toBe(true);
    await detail().onClick();
    expect(list().previewOpen).toBe(false);
    row(0).onDblclick({});
    await settle();
    expect(list().current.id).toBe('D');
    expect(grid()['row-selection'].selectedRowKeys).toEqual(['B']);
    state.denied = 'system:user:query';
    await settle();
    expect(list().previewOpen).toBe(false);
    expect(grid()['row-selection'].selectedRowKeys).toEqual([]);
  });

  it('取消旧确认后，迟到的点击不能提交原目标或关闭新确认', async () => {
    const { root, check } = await mount(Messages);
    await check('A');
    await click(root, '删除');
    const first = calls.confirm.mock.lastCall![0];
    first.onCancel();
    await check('B');
    await click(root, '删除');
    const second = calls.confirm.mock.lastCall![0];
    first.afterClose();
    await first.onOk();
    await second.onOk();
    expect(calls.deleteMessage).toHaveBeenCalledOnce();
    expect(calls.deleteMessage).toHaveBeenCalledWith('B');
  });

  it('日志详情按勾选行发起请求，旧响应不能覆盖用户双击打开的详情', async () => {
    const { root, row, check, detail, find } = await mount(ErrorLog);
    let complete!: (response: object) => void;
    calls.detail.mockReturnValueOnce(new Promise((resolve) => { complete = resolve; }))
      .mockResolvedValueOnce({ data: { id: 'C', requestId: '新响应' } });
    row(0).onClick({ detail: 1 });
    await check('B');
    const pending = detail().onClick();
    await settle();
    expect(calls.detail).toHaveBeenCalledWith('B');
    expect(find('panel').open).toBe(true);
    row(2).onDblclick({});
    await settle();
    expect(calls.detail).toHaveBeenLastCalledWith('C');
    complete({ data: { id: 'B', requestId: '旧响应' } });
    await pending;
    await settle();
    expect(content(root)).toContain('新响应');
    expect(content(root)).not.toContain('旧响应');
    state.denied = 'support:errorLog:detail';
    await settle();
    expect(find('panel').open).toBe(false);
  });

  it.each([
    ['缓存', Cache], ['消息', Messages], ['登录锁定', LoginFail], ['热加载', Reload], ['序列号', Serial],
  ] as const)('%s 详情采用唯一勾选，双击和上下条按实际打开的记录联动', async (_title, page) => {
    const { root, row, list, detail, check, grid, find } = await mount(page);
    expect(detail().disabled).toBe(true);
    await check('B');
    expect(detail().disabled).toBe(false);
    await click(root, '详情');
    expect(list().current).toBe(grid().dataSource[1]);
    list().closePreview();
    row(0).onClick({ detail: 1 });
    await settle();
    expect(list().current).toBe(grid().dataSource[0]);
    await click(root, '详情');
    expect(list().current).toBe(grid().dataSource[1]);
    await check('B', 'C');
    expect(detail().disabled).toBe(true);
    list().closePreview();
    await detail().onClick();
    expect(list().previewOpen).toBe(false);
    row(2).onDblclick({});
    await settle();
    expect(list().current).toBe(grid().dataSource[2]);
    if (page === Reload) expect(find('result').tag).toBe('C');
    if (page === Serial) expect(find('history')['serial-number-id']).toBe('C');
    list().navigation.previous();
    await settle();
    expect(list().current).toBe(grid().dataSource[1]);
    list().closePreview();
    await check();
    await click(root, '详情');
    expect(list().current).toBe(grid().dataSource[1]);
    expect(calls.confirm).not.toHaveBeenCalled();
  });

  it.each([
    ['清除', Cache, calls.removeCache, 'support:cache:delete', 'B'],
    ['删除', Messages, calls.deleteMessage, 'system:message:delete', 'B'],
    ['解除锁定', LoginFail, calls.unlock, 'support:protect:delete', ['B', 'C']],
  ] as const)('%s 重新验证同一目标、原会话、授权及防连点', async (button, page, execute, permission, expected) => {
    const { root, row, check } = await mount(page);
    row(0).onClick({ detail: 1 });
    const confirm = async () => {
      await check(...(typeof expected === 'string' ? [expected] : expected));
      await click(root, button);
      return calls.confirm.mock.lastCall![0];
    };
    const stale = await confirm();
    await check('A');
    await stale.onOk();
    expect(calls.destroy).toHaveBeenCalledOnce();
    const denied = await confirm();
    state.denied = permission;
    await denied.onOk();
    await settle();
    state.denied = '';
    const previous = await confirm();
    state.session++;
    await previous.onOk();
    await settle();
    expect(execute).not.toHaveBeenCalled();
    const active = await confirm();
    await Promise.all([active.onOk(), active.onOk()]);
    expect(execute).toHaveBeenCalledOnce();
    expect(execute).toHaveBeenCalledWith(expected);
    expect(calls.success).toHaveBeenCalledOnce();
  });

  it('已打开的确认不允许刷新后同名的缓存替换原记录', async () => {
    const { root, check, find } = await mount(Cache);
    await check('B');
    await click(root, '清除');
    const old = calls.confirm.mock.lastCall![0];
    await find('operator').refresh();
    await settle();
    await check('B');
    await old.onOk();
    expect(calls.removeCache).not.toHaveBeenCalled();
  });

  it.each([['添加属性', JsonConfig], ['添加查询条件', Query]] as const)('%s 解除表头查排后定位新行，旧勾选不自动带入', async (button, page) => {
    const { root, api, grid, list, check } = await mount(page);
    const properties = ['A', 'B'].map((fieldName) => ({ fieldName, label: fieldName, scalarType: 'String' }));
    if (page === JsonConfig) api.showModal({ shape: 'OBJECT', objectSource: 'GENERATED', generatedType: { typeName: 'T', properties } });
    else api.setData([], { queryFields: properties });
    await settle();
    const header = () => all(root).find((item) => item.type === 'header' && item.props.field === 'fieldName')!.props;
    header().onSort();
    await settle();
    header().onFilter('A');
    await settle();
    expect(grid().dataSource).toHaveLength(1);
    const key = grid()['row-key'];
    const first = grid().dataSource[0];
    await check(typeof key === 'string' ? first[key] : key(first));
    expect(list().selected).toHaveLength(1);
    await click(root, button);
    expect(grid().dataSource).toHaveLength(3);
    expect(list().current).toBe(grid().dataSource[2]);
    expect(list().selected).toEqual([]);
    expect(header().ascending).toBeNull();
    expect(header().filter).toBeUndefined();
  });
});
