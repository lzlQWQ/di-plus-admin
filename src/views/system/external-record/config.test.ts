import { reactive } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from './list.vue';

const get = vi.hoisted(() => vi.fn());
const state = reactive({ allowed: true, current: true, hidden: new Set<string>(), version: 1 });
vi.mock('/@/lib/axios', () => ({ getRequest: get }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => state.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    get permissionVersion() {
      return state.version;
    },
    hasPermission: (key: string) => state.allowed && key === 'system:externalRecord:query',
    canViewField: (resource: string, key: string) => resource === 'externalRecord' && !state.hidden.has(key),
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('../__tests__/record-panel-stub'));
vi.mock('/@/components/framework/record-list/record-table.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('grid'),
}));
vi.mock('/@/components/framework/boolean-select/index.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('status') }));
vi.mock('/@/components/support/table-operator/index.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('operator') }));

const rootPath = '/admin/external-record';
const modules = [
  { kind: 'order', title: '订单' },
  { kind: 'stock', title: '库存' },
];
const first = {
  id: '9223372036854775801',
  docNo: 'ERP-001',
  sourceVersion: '9007199254740993',
  appId: 'APP-1',
  title: '订单标题',
  withdrawn: true,
  reason: '来源系统撤回单据',
  lines: [{ lineNo: '01', itemCode: 'ST-001', quantity: '123456789.1001' }],
};
const second = { ...first, id: '9223372036854775802', docNo: 'ERP-002', withdrawn: false };
async function mount() {
  const root = node('root');
  const app = renderer.createApp(List);
  for (const name of [
    'a-form',
    'a-row',
    'a-form-item',
    'a-input',
    'a-button',
    'a-select',
    'a-spin',
    'a-card',
    'a-tag',
    'a-pagination',
    'a-empty',
    'a-tabs',
    'a-tab-pane',
  ]) {
    app.component(name, container(name));
  }
  app.mount(root);
  await settle();
  const nodes = (type: string) => all(root).filter((item) => item.type === type);
  const grid = () => nodes('grid')[0].props;
  const open = async () => {
    grid().customRow(grid()['data-source'][0], 0).onDblclick({});
    await settle();
  };
  return { app, root, nodes, grid, open };
}
beforeEach(() => {
  state.allowed = true;
  state.current = true;
  state.hidden.clear();
  get.mockReset().mockImplementation(async (url: string) => {
    if (url === rootPath + '/modules') return { data: modules };
    if (url === rootPath + '/order/page') return { data: { list: [first, second], total: 2 } };
    if (url === rootPath + '/stock/page') return { data: { list: [], total: 0 } };
    if (url === rootPath + '/order/' + first.id) return { data: first };
    if (url === rootPath + '/order/' + second.id) return { data: second };
    throw new Error('意外请求 ' + url);
  });
});

describe('管理端外部已办记录', () => {
  it('无查询权不加载模块，无业务模块不猜测默认路径', async () => {
    state.allowed = false;
    const { app, nodes } = await mount();
    expect(get).not.toHaveBeenCalled();
    get.mockResolvedValueOnce({ data: [] });
    state.allowed = true;
    await settle();
    expect(get).toHaveBeenCalledTimes(1);
    expect(nodes('grid')).toHaveLength(0);
    app.unmount();
  });
  it('收起精确条件仍显示生效数量，重置清除计数，未授权时不显示展开入口', async () => {
    const { app, root, nodes, grid } = await mount();
    expect(nodes('a-input')).toHaveLength(1);
    await click(root, '更多');
    expect(nodes('a-input')).toHaveLength(4);
    grid().query.externalId = 'DEMO-TEST';
    await click(root, '收起');
    expect(content(root)).toContain('更多 (1)');
    await click(root, '重置');
    expect(content(root)).not.toContain('更多 (1)');
    for (const key of ['appId', 'externalId', 'referenceNo']) state.hidden.add(key);
    await settle();
    expect(content(root)).not.toContain('更多');
    app.unmount();
  });
  it('无校验模型的查询表单通过提交事件按外部主键查第一页', async () => {
    const { app, root, nodes, grid } = await mount();
    await click(root, '更多');
    grid().query.pageNum = 2;
    grid().query.externalId = ' DEMO-KEY ';
    const form = nodes('a-form')[0].props;
    expect(form.onFinish).toBeUndefined();
    await form.onSubmit();
    expect(get).toHaveBeenCalledTimes(3);
    expect(get).toHaveBeenLastCalledWith(rootPath + '/order/page', expect.objectContaining({ pageNum: 1, externalId: 'DEMO-KEY' }));
    app.unmount();
  });
  it('仅查询已授权模块，保留有效状态 false，重置清除精确条件和表头筛选', async () => {
    const { app, root, nodes, grid } = await mount();
    expect(nodes('a-select')[0].props.options).toEqual(modules);
    const query = grid().query;
    Object.assign(query, {
      pageNum: 2,
      withdrawn: false,
      keyword: ' 订单 ',
      appId: ' APP-1 ',
      referenceNo: ' R-1 ',
      externalId: ' ID-1 ',
      headerSort: { field: 'sourceVersion', asc: false },
      headerFilters: [{ field: 'docNo', value: 'ERP' }],
    });
    await grid().onQueryChange();
    expect(get).toHaveBeenLastCalledWith(
      rootPath + '/order/page',
      expect.objectContaining({
        pageNum: 1,
        withdrawn: false,
        keyword: '订单',
        appId: 'APP-1',
        referenceNo: 'R-1',
        externalId: 'ID-1',
        headerSort: query.headerSort,
        headerFilters: query.headerFilters,
      })
    );
    await click(root, '重置');
    expect(grid().query).toEqual({ pageNum: 1, pageSize: query.pageSize });
    nodes('a-select')[0].props.onChange('forbidden');
    expect(get).toHaveBeenCalledTimes(4);
    app.unmount();
  });
  it('双击先显示加载状态，切到下一条后迟到的响应不能覆盖详情，精确保留版本和明细小数', async () => {
    const { app, root, nodes, open } = await mount();
    let resolve!: (value: unknown) => void;
    get.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    await open();
    expect(content(root)).toContain('正在加载外部记录');
    expect(get).toHaveBeenLastCalledWith(rootPath + '/order/' + first.id);
    await nodes('record-panel')[0].props.navigation.next();
    await settle();
    resolve({ data: first });
    await settle();
    expect(content(root)).toContain(second.docNo);
    expect(content(root)).toContain('来源有效');
    expect(content(root)).toContain(first.sourceVersion);
    expect(content(root)).not.toContain(first.docNo);
    nodes('a-tabs')[0].props['onUpdate:activeKey']('lines');
    await settle();
    expect(nodes('grid')[1].props['data-source'][0].quantity).toBe('123456789.1001');
    await click(root, '关闭');
    expect(nodes('record-panel')).toHaveLength(0);
    app.unmount();
  });
  it('收回字段权后不保留旧详情、组合检索或明细数量', async () => {
    const { app, root, nodes, grid, open } = await mount();
    await open();
    expect(content(root)).toContain('来源已撤回');
    expect(content(root)).toContain(first.reason);
    state.hidden = new Set(['title', 'appId', 'lines', 'reason']);
    state.version++;
    await settle();
    expect(nodes('record-panel')).toHaveLength(0);
    expect(grid().columns.some((col: { dataIndex: string }) => state.hidden.has(col.dataIndex))).toBe(false);
    await click(root, '更多');
    expect(nodes('a-input').map((input) => input.props.placeholder)).toEqual(['完整外部记录键', '完整关联单号']);
    await open();
    expect(content(root)).not.toContain(first.title);
    expect(content(root)).not.toContain(first.reason);
    expect(content(root)).not.toContain(first.appId);
    expect(nodes('a-tab-pane')).toHaveLength(1);
    expect(nodes('grid')).toHaveLength(1);
    state.allowed = false;
    await settle();
    expect(nodes('record-panel')).toHaveLength(0);
    expect(nodes('grid')).toHaveLength(0);
    app.unmount();
  });
  it('按明细字段授权展示，隐藏行号时仍有独立行键', async () => {
    state.hidden = new Set(['quantity', 'lineNo']);
    const { app, nodes, open } = await mount();
    await open();
    nodes('a-tabs')[0].props['onUpdate:activeKey']('lines');
    await settle();
    const lines = nodes('grid')[1].props;
    expect(lines.columns.map((col: { dataIndex: string }) => col.dataIndex)).toEqual(['itemCode', 'unit', 'referenceLineNo']);
    expect(lines['data-source'][0]).toEqual({ key: 0, itemCode: 'ST-001' });
    state.hidden = new Set(['lineNo', 'itemCode', 'quantity', 'unit', 'referenceLineNo']);
    await settle();
    expect(nodes('grid')).toHaveLength(1);
    expect(nodes('a-tab-pane')).toHaveLength(1);
    app.unmount();
  });
  it('切换模块后丢弃前一个模块的慢响应', async () => {
    const { app, nodes, grid } = await mount();
    let resolve!: (value: unknown) => void;
    get.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    grid().onQueryChange();
    nodes('a-select')[0].props.onChange('stock');
    await settle();
    resolve({ data: { list: [first], total: 1 } });
    await settle();
    expect(grid()['data-source']).toEqual([]);
    expect(get).toHaveBeenLastCalledWith(rootPath + '/stock/page', expect.objectContaining({ pageNum: 1 }));
    app.unmount();
  });
});
