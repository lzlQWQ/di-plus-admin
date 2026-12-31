import { defineComponent, h, reactive } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from './list.vue';

const get = vi.hoisted(() => vi.fn());
const put = vi.hoisted(() => vi.fn());
const warning = vi.hoisted(() => vi.fn());
const permission = vi.hoisted(() => vi.fn());
const confirm = vi.hoisted(() => vi.fn());
const state = reactive({ allowed: true, current: true, edit: false, hidden: new Set<string>(), locked: new Set<string>(), version: 1 });
vi.mock('/@/lib/axios', () => ({ getRequest: get, putRequest: put }));
vi.mock('/@/api/system/login-api', () => ({ loginApi: { queryPermissionVersion: permission } }));
vi.mock('/@/components/framework/record-panel/changes', () => ({ confirmChanges: confirm }));
vi.mock('ant-design-vue', async (load) => ({
  ...(await load<typeof import('ant-design-vue')>()),
  message: { success: vi.fn(), warning },
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: () => state.current,
  readSaveFailure: (error: { data?: { code: number } }) => ({ code: error.data?.code }),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    get permissionVersion() {
      return state.version;
    },
    hasPermission: (key: string) => state.allowed && (key === 'system:externalRecord:query' || (state.edit && key === 'system:externalRecord:edit')),
    canViewField: (resource: string, key: string) => resource === 'externalRecord' && !state.hidden.has(key),
    canEditField: (resource: string, key: string) => resource === 'externalRecord' && !state.locked.has(key),
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('../__tests__/record-panel-stub'));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => {
        const lines = attrs['row-key'] === 'key' ? (attrs['data-source'] as object[]) : [];
        const columns = attrs.columns as object[];
        return h('grid', attrs, [
          ...(slots.action?.() || []),
          ...lines.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column }))),
        ]);
      };
    },
  }),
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
  version: 0,
  referenceNo: 'REF-1',
  completedAt: '2026-12-29 11:31:20',
  withdrawn: true,
  reason: '来源系统撤回单据',
  lines: [{ lineNo: '01', itemCode: 'ST-001', quantity: '123456789.1001', unit: '件' }],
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
    'a-date-picker',
    'a-input-number',
    'a-space',
    'a-button',
    'a-select',
    'a-spin',
    'a-card',
    'a-tag',
    'a-radio-group',
    'a-radio',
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
  const open = async (index = 0) => {
    grid().customRow(grid()['data-source'][index], index).onDblclick({});
    await settle();
  };
  const field = (name: string, index = 0) => all(root).filter((item) => item.props['aria-label'] === name)[index]?.props;
  const save = () => nodes('a-button').find((item) => content(item) === '保存')?.props;
  return { app, root, nodes, grid, open, field, save };
}
beforeEach(() => {
  permission.mockReset().mockImplementation(async () => ({ data: state.version }));
  confirm.mockReset().mockResolvedValue('stay');
  warning.mockClear();
  state.allowed = true;
  state.current = true;
  state.edit = false;
  state.locked.clear();
  put.mockReset().mockResolvedValue({ data: second.id });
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
    expect(lines['data-source'][0]).toEqual({ key: 0, itemCode: 'ST-001', unit: '件' });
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

  it('仅查询与已撤回状态均不允许更正，未回传版本时同样只读', async () => {
    const { app, open, root, save, field } = await mount();
    await open(1);
    expect(save()).toBeUndefined();
    expect(field('标题')).toBeUndefined();
    await click(root, '关闭');
    state.edit = true;
    await open();
    expect(content(root)).toContain('已撤回的记录仅供查看');
    expect(save()).toBeUndefined();
    await click(root, '关闭');
    get.mockResolvedValueOnce({ data: { ...second, version: undefined } });
    await open(1);
    expect(save()).toBeUndefined();
    app.unmount();
  });

  it('按字段修改记录，只提交有权的差异并保留零版本和显式清空，成功刷新列表', async () => {
    state.edit = true;
    state.locked.add('docNo');
    state.hidden.add('completedAt');
    const { app, root, open, save, field, nodes } = await mount();
    await open(1);
    expect(save()?.disabled).toBe(true);
    expect(field('外部单号').disabled).toBe(true);
    expect(field('外部办结时间')).toBeUndefined();
    expect(field('外部记录键')).toBeUndefined();
    field('外部单号')['onUpdate:value']('伪造的无权修改');
    field('标题')['onUpdate:value']('临时');
    field('标题')['onUpdate:value'](second.title);
    await settle();
    expect(save()?.disabled).toBe(true);
    field('标题')['onUpdate:value']('已更正');
    field('关联单号')['onUpdate:value'](undefined);
    await settle();
    expect(nodes('record-panel')[0].props.dirty).toBe(true);
    get.mockResolvedValueOnce({ data: { list: [first, second], total: 2 } })
      .mockResolvedValueOnce({ data: { ...second, title: '已更正', referenceNo: '', version: 1 } });
    await click(root, '保存');
    expect(put).toHaveBeenCalledWith(rootPath + '/order/local', { id: second.id, version: 0, title: '已更正', referenceNo: '' });
    expect(nodes('record-panel')).toHaveLength(1);
    expect(nodes('record-panel')[0].props.dirty).toBe(false);
    expect(get).toHaveBeenNthCalledWith(get.mock.calls.length - 1, rootPath + '/order/page', expect.anything());
    expect(field('标题').value).toBe('已更正');
    field('标题')['onUpdate:value']('继续更正');
    await settle();
    get.mockResolvedValueOnce({ data: { list: [first, second], total: 2 } })
      .mockResolvedValueOnce({ data: { ...second, title: '已更正', referenceNo: '', version: 1 } });
    await click(root, '保存');
    expect(put).toHaveBeenLastCalledWith(rootPath + '/order/local', { id: second.id, version: 1, title: '继续更正' });
    expect(content(root)).toContain('更正已保存');
    expect(content(root)).not.toContain('请求结果未知');
    expect(save()).toBeUndefined();
    get.mockResolvedValueOnce({ data: { ...second, title: '继续更正', referenceNo: '', version: 2 } });
    await click(root, '重新读取');
    expect(content(root)).toContain('无需再次提交');
    expect(put).toHaveBeenCalledTimes(2);
    app.unmount();
  });

  it('缺少明细组修改权时只能查看明细，不阻断有权的主项', async () => {
    state.edit = true;
    state.locked.add('lines');
    const { app, root, open, field, nodes } = await mount();
    await open(1);
    expect(content(root)).toContain('更正明细需要');
    expect(content(root)).toContain('123456789.1001');
    expect(content(root)).not.toContain('添加明细');
    nodes('record-panel')[0].props.draft.lines[0].quantity = '0';
    field('外部办结时间')['onUpdate:value']('2026-12-28 06:00:00');
    await settle();
    await click(root, '保存');
    expect(put).toHaveBeenCalledWith(rootPath + '/order/local', { id: second.id, version: 0, completedAt: '2026-12-28 06:00:00' });
    app.unmount();
  });

  it('仅有数量列修改权时隐藏未授权字段，禁增删、整组替换或提交只读列', async () => {
    state.edit = true;
    state.hidden = new Set(['itemCode', 'lineNo', 'referenceLineNo']);
    state.locked = new Set(['docNo', 'title', 'completedAt', 'referenceNo', 'unit']);
    const { app, root, open, nodes, field, save } = await mount();
    const lines = [first.lines[0], { ...first.lines[0], lineNo: '02' }];
    get.mockResolvedValueOnce({ data: { ...second, lines } });
    await open(1);
    expect(content(root)).toContain('可修改已授权的列');
    expect(nodes('a-button').some((button) => ['添加明细', '移除明细'].includes(content(button)))).toBe(false);
    expect(nodes('grid')[1].props.rowSelection).toBeUndefined();
    expect(nodes('grid')[1].props['data-source'][0]).toEqual({ key: 0, quantity: first.lines[0].quantity, unit: '件' });
    expect(field('项目编号 / 款号')).toBeUndefined();
    expect(field('单位').disabled).toBe(true);
    expect(field('数量').disabled).toBe(false);
    field('单位')['onUpdate:value']('伪造只读字段');
    await settle();
    expect(save()?.disabled).toBe(true);
    field('数量', 1)['onUpdate:value']('1.0000001');
    await settle();
    await click(root, '保存');
    expect(put).not.toHaveBeenCalled();
    expect(content(root)).toContain('第 2 行数量需为');
    field('数量', 1)['onUpdate:value']('0');
    await settle();
    await click(root, '保存');
    expect(put).toHaveBeenCalledWith(rootPath + '/order/local', { id: second.id, version: 0, linePatches: [{ index: 1, quantity: '0' }] });
    app.unmount();
  });

  it('部分授权修改原行号时先校验重复，支持清空关联行号并同时更新主项', async () => {
    state.edit = true;
    state.locked.add('quantity');
    const { app, root, open, field } = await mount();
    const lines = [
      { ...first.lines[0], referenceLineNo: 'K' },
      { ...first.lines[0], lineNo: '02' },
    ];
    get.mockResolvedValueOnce({ data: { ...second, lines } });
    await open(1);
    field('标题')['onUpdate:value']('新标题');
    field('外部行号', 1)['onUpdate:value']('01');
    field('关联行号')['onUpdate:value'](undefined);
    await settle();
    await click(root, '保存');
    expect(put).not.toHaveBeenCalled();
    expect(content(root)).toContain('第 2 行外部行号重复');
    field('外部行号', 1)['onUpdate:value']('X');
    await settle();
    await click(root, '保存');
    expect(put).toHaveBeenCalledWith(rootPath + '/order/local', {
      id: second.id,
      version: 0,
      title: '新标题',
      linePatches: [
        { index: 0, referenceLineNo: '' },
        { index: 1, lineNo: 'X' },
      ],
    });
    app.unmount();
  });

  it('局部修改遇到换序时按可见行号对齐最新明细，新保存使用最新序号', async () => {
    state.edit = true;
    state.hidden.add('itemCode');
    put.mockRejectedValueOnce({ data: { code: 30038 } });
    const { app, root, open, field } = await mount();
    await open(1);
    field('数量')['onUpdate:value']('5');
    await settle();
    const rows = [
      { ...first.lines[0], lineNo: 'N', quantity: '4' },
      { ...first.lines[0], unit: '米' },
    ];
    get.mockResolvedValueOnce({ data: { ...second, version: 6, lines: rows } });
    await click(root, '保存');
    expect(content(root)).toContain('外部行号 01 · 数量');
    expect(content(root)).not.toContain('ST-001');
    await click(root, '核对后继续编辑');
    expect(field('数量', 0).value).toBe('4');
    expect(field('数量', 1).value).toBe('5');
    expect(field('单位', 1).value).toBe('米');
    await click(root, '保存');
    expect(put).toHaveBeenLastCalledWith(rootPath + '/order/local', { id: second.id, version: 6, linePatches: [{ index: 1, quantity: '5' }] });
    app.unmount();
  });

  it.each(['无行号权', '原行消失', '重复行号'])('局部更正遇到版本冲突且%s，原输入仅供核对，不能套用新明细序号', async (reason) => {
    state.edit = true;
    state.hidden.add('itemCode');
    if (reason === '无行号权') state.hidden.add('lineNo');
    put.mockRejectedValueOnce({ data: { code: 30038 } });
    const { app, root, open, field, save } = await mount();
    await open(1);
    field('数量')['onUpdate:value']('5.02');
    await settle();
    const item = { ...first.lines[0], lineNo: reason === '原行消失' ? 'N' : '01', quantity: '5.11' };
    get.mockResolvedValueOnce({ data: { ...second, version: 1, lines: reason === '重复行号' ? [item, item] : [item] } });
    await click(root, '保存');
    expect(content(root)).toContain('无法确认原明细');
    expect(content(root)).toContain('5.02');
    expect(content(root)).not.toContain('5.11');
    expect(content(root)).not.toContain('ST-001');
    if (reason === '无行号权') expect(content(root)).not.toContain('外部行号 01');
    expect(content(root)).not.toContain('核对后继续编辑');
    expect(save()).toBeUndefined();
    expect(put).toHaveBeenCalledTimes(1);
    app.unmount();
  });

  it('无行号权的断网输入仅在回读确认相同版本后恢复', async () => {
    state.edit = true;
    state.hidden.add('lineNo');
    put.mockRejectedValueOnce(new Error('offline'));
    const { app, root, open, field } = await mount();
    await open(1);
    field('单位')['onUpdate:value']('米');
    await settle();
    await click(root, '保存');
    await click(root, '重新读取');
    expect(content(root)).toContain('原第 1 行 · 单位');
    await click(root, '核对后继续编辑');
    expect(field('单位').value).toBe('米');
    expect(put).toHaveBeenCalledTimes(1);
    app.unmount();
  });

  it('明细精度、重复行号和必填错误定位到明细页签，输入修正后仅提交业务列', async () => {
    state.edit = true;
    const { app, root, open, nodes, field } = await mount();
    await open(1);
    const change = (column: string, value: string, index = 0) => field(column, index)['onUpdate:value'](value);
    await click(root, '添加明细');
    change('外部行号', '01', 1);
    change('项目编号 / 款号', 'KH-2', 1);
    change('数量', '0', 1);
    change('单位', '米', 1);
    nodes('a-tabs')[0].props['onUpdate:activeKey']('main');
    await settle();
    await click(root, '保存');
    expect(put).not.toHaveBeenCalled();
    expect(nodes('a-tabs')[0].props['active-key']).toBe('lines');
    expect(content(root)).toContain('第 2 行外部行号重复');
    change('外部行号', '02', 1);
    change('数量', '123456789012.1234567');
    await settle();
    expect(content(root)).toContain('小数最多 6 位');
    change('数量', '123456789012.123456');
    await settle();
    await click(root, '保存');
    expect(put).toHaveBeenCalledWith(rootPath + '/order/local', {
      id: second.id,
      version: 0,
      lines: [
        { ...first.lines[0], quantity: '123456789012.123456' },
        { lineNo: '02', itemCode: 'KH-2', quantity: '0', unit: '米' },
      ],
    });
    expect(first.lines[0].quantity).toBe('123456789.1001');
    app.unmount();
  });

  it('清空明细提交空数组，页面行键与来源版本均不回传', async () => {
    state.edit = true;
    const { app, root, open, nodes } = await mount();
    await open(1);
    nodes('grid')[1].props.rowSelection.onChange([0]);
    await settle();
    await click(root, '移除明细');
    await click(root, '保存');
    expect(put).toHaveBeenCalledWith(rootPath + '/order/local', { id: second.id, version: 0, lines: [] });
    app.unmount();
  });

  it.each(['partnerSupplierAccount', 'partnerFactoryAccount'])('收款回执 %s 仅能更正回执号和办结时间', async (kind) => {
    state.edit = true;
    const normal = get.getMockImplementation()!;
    get.mockImplementation((url: string) => {
      if (url === rootPath + '/modules') return Promise.resolve({ data: [{ kind, title: '收款账户回执' }] });
      return normal(url.replace(kind, 'order'));
    });
    const { app, root, open, nodes, field } = await mount();
    await open(1);
    expect(field('标题').disabled).toBe(true);
    expect(field('关联单号')).toBeUndefined();
    expect(nodes('grid')).toHaveLength(1);
    expect(nodes('a-tab-pane')).toHaveLength(2);
    expect(nodes('a-empty')[0].props.description).toContain('收款账户只登记办结回执');
    expect(content(root)).not.toContain(first.lines[0].itemCode);
    field('外部单号')['onUpdate:value']('RECEIPT-123456789');
    await settle();
    await click(root, '保存');
    expect(put).not.toHaveBeenCalled();
    field('外部单号')['onUpdate:value']('RC-02');
    await settle();
    await click(root, '保存');
    expect(put).toHaveBeenCalledWith(rootPath + '/' + kind + '/local', { id: second.id, version: 0, docNo: 'RC-02' });
    app.unmount();
  });

  it('编辑未确认时保留当前行、业务模块和分页，防重复提交及旧会话写入', async () => {
    state.edit = true;
    const { app, nodes, field, open, grid, save } = await mount();
    await open(1);
    field('标题')['onUpdate:value']('草稿');
    await settle();
    await nodes('a-select')[0].props.onChange('stock');
    await nodes('a-pagination')[0].props.onChange(2, 20);
    await grid().onQueryChange();
    await nodes('record-panel')[0].props.navigation.previous();
    await settle();
    expect(field('标题').value).toBe('草稿');
    expect(get).toHaveBeenCalledTimes(3);
    state.current = false;
    await save()?.onClick();
    expect(put).not.toHaveBeenCalled();
    state.current = true;
    let done!: () => void;
    put.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          done = resolve;
        })
    );
    const submit = save()!.onClick;
    const response = submit();
    await submit();
    expect(put).toHaveBeenCalledTimes(1);
    done();
    await response;
    app.unmount();
  });

  it('校验失败保留输入，版本冲突核对后按新版本另行保存，保留对方未冲突修改', async () => {
    state.edit = true;
    put.mockRejectedValueOnce({ data: { code: 30001 } }).mockRejectedValueOnce({ data: { code: 30038 } });
    const { app, root, nodes, field, open, save } = await mount();
    await open(1);
    field('标题')['onUpdate:value']('待核对');
    await settle();
    const staleSubmit = save()!.onClick;
    await click(root, '保存');
    expect(field('标题').value).toBe('待核对');
    expect(save()?.loading).toBe(false);
    get.mockResolvedValueOnce({ data: { ...second, title: '其他人填写的标题', docNo: '新单号', version: 3 } });
    await click(root, '保存');
    expect(nodes('record-panel')[0].props.dirty).toBe(true);
    expect(save()).toBeUndefined();
    expect(content(root)).toContain('待核对');
    expect(content(root)).toContain('其他人填写的标题');
    expect(content(root)).toContain('还有 1 处同时被修改');
    await click(root, '关闭');
    await staleSubmit();
    expect(permission).toHaveBeenCalledTimes(1);
    expect(warning).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(2);
    nodes('a-radio-group')[0].props['onUpdate:value']('mine');
    await settle();
    await click(root, '核对后继续编辑');
    expect(field('标题').value).toBe('待核对');
    expect(field('外部单号').value).toBe('新单号');
    expect(put).toHaveBeenCalledTimes(2);
    await click(root, '保存');
    expect(put).toHaveBeenLastCalledWith(rootPath + '/order/local', { id: second.id, version: 3, title: '待核对' });
    expect(get).toHaveBeenNthCalledWith(get.mock.calls.length - 1, rootPath + '/order/page', expect.anything());
    expect(nodes('record-panel')).toHaveLength(1);
    app.unmount();
  });

  it('重新打开显示本地更正标记，日期清空拦截，撤销更正权后不再显示保存按钮', async () => {
    state.edit = true;
    const { app, root, open, nodes, field, save } = await mount();
    get.mockResolvedValueOnce({ data: { ...second, localEdited: true, version: 1 } });
    await open(1);
    expect(content(root)).toContain('本地已更正');
    field('外部办结时间')['onUpdate:value'](null);
    await settle();
    await click(root, '保存');
    expect(put).not.toHaveBeenCalled();
    expect(nodes('a-form-item').some((item) => item.props.help === '请选择外部办结时间')).toBe(true);
    state.edit = false;
    await settle();
    expect(save()).toBeUndefined();
    expect(content(root)).toContain(second.completedAt);
    app.unmount();
  });

  it('满 100 行禁止继续增加，移除最后一行后仍按全部明细保存', async () => {
    state.edit = true;
    const { app, root, open, nodes } = await mount();
    const lines = Array.from({ length: 100 }, (_, index) => ({ ...first.lines[0], lineNo: 'L' + index }));
    get.mockResolvedValueOnce({ data: { ...second, lines } });
    await open(1);
    const add = nodes('a-button').find((button) => content(button) === '添加明细')!.props;
    expect(add.disabled).toBe(true);
    add.onClick();
    nodes('grid')[1].props.rowSelection.onChange([99]);
    await settle();
    await click(root, '移除明细');
    await click(root, '保存');
    expect(put).toHaveBeenCalledWith(rootPath + '/order/local', { id: second.id, version: 0, lines: lines.slice(0, 99) });
    app.unmount();
  });

  it.each([30004, 30009])('重复提交 %i 先由用户重新读取，已生效的修改不能重发', async (code) => {
    state.edit = true;
    put.mockRejectedValueOnce({ data: { code } });
    const { app, root, open, field, nodes, save } = await mount();
    await open(1);
    field('标题')['onUpdate:value']('其实已保存');
    await settle();
    const submit = save()!.onClick;
    await click(root, '保存');
    await submit();
    expect(permission).not.toHaveBeenCalled();
    expect(save()).toBeUndefined();
    expect(content(root)).toContain('请重新读取后核对');
    expect(nodes('record-panel')[0].props.draft.title).toBe('其实已保存');
    expect(nodes('record-panel')[0].props['save-changes']).toBeUndefined();
    get.mockResolvedValueOnce({ data: { ...second, title: '其实已保存', version: 1 } });
    await click(root, '重新读取');
    expect(content(root)).toContain('无需再次提交');
    await click(root, '查看最新记录');
    expect(save()?.disabled).toBe(true);
    expect(nodes('record-panel')[0].props.dirty).toBe(false);
    expect(warning).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(1);
    await click(root, '取消');
    expect(get).toHaveBeenLastCalledWith(rootPath + '/order/page', expect.anything());
    app.unmount();
  });

  it('断网时 100 行输入保存在窗口内，回读失败可继续核对，新版其他行不被旧草稿覆盖', async () => {
    state.edit = true;
    put.mockRejectedValueOnce(new Error('timeout'));
    const { app, root, open, field, nodes, save } = await mount();
    const lines = Array.from({ length: 100 }, (_, index) => ({ ...first.lines[0], lineNo: 'L' + index }));
    get.mockResolvedValueOnce({ data: { ...second, lines } });
    await open(1);
    field('数量', 99)['onUpdate:value']('123456789012.123456');
    await settle();
    await click(root, '保存');
    expect(save()).toBeUndefined();
    permission.mockRejectedValueOnce(new Error('offline'));
    await click(root, '重新读取');
    expect(content(root)).toContain('未能读取最新记录');
    expect(nodes('record-panel')[0].props.draft.lines).toHaveLength(100);
    expect(put).toHaveBeenCalledTimes(1);
    const changed = lines.map((line, index) => (index === 0 ? { ...line, quantity: '0' } : line));
    get.mockResolvedValueOnce({ data: { ...second, lines: changed, version: 4 } });
    await click(root, '重新读取');
    expect(content(root)).toContain('123456789012.123456');
    expect(content(root)).toContain('外部行号 L99');
    expect(nodes('a-radio-group')).toHaveLength(0);
    await click(root, '核对后继续编辑');
    expect(field('数量', 0).value).toBe('0');
    expect(field('数量', 99).value).toBe('123456789012.123456');
    expect(put).toHaveBeenCalledTimes(1);
    await click(root, '保存');
    expect(put.mock.calls[1][1].lines).toHaveLength(100);
    expect(put.mock.calls[1][1].version).toBe(4);
    app.unmount();
  });

  it('同一行冲突选用最新值，放弃确认不显示明文，取消后还可重新选择', async () => {
    state.edit = true;
    put.mockRejectedValueOnce({ data: { code: 30038 } });
    const { app, root, open, field, nodes, save } = await mount();
    await open(1);
    field('数量')['onUpdate:value']('2.01');
    await settle();
    get.mockResolvedValueOnce({ data: { ...second, version: 1, lines: [{ ...first.lines[0], quantity: '3' }] } });
    await click(root, '保存');
    nodes('a-radio-group')[0].props['onUpdate:value']('latest');
    await settle();
    await click(root, '核对后继续编辑');
    expect(confirm).toHaveBeenCalledWith(['外部明细'], false, '保存', '继续', '以下修改将被最新记录替换，其他输入会保留。');
    expect(content(root)).toContain('2.01');
    confirm.mockResolvedValueOnce('discard');
    await click(root, '核对后继续编辑');
    expect(field('数量').value).toBe('3');
    expect(save()?.disabled).toBe(true);
    app.unmount();
  });

  it('重新读取发现来源已撤回，只能核对和重新读取，不能继续保存', async () => {
    state.edit = true;
    put.mockRejectedValueOnce({ data: { code: 30038 } });
    const { app, root, open, field, save } = await mount();
    await open(1);
    field('标题')['onUpdate:value']('待核对');
    await settle();
    get.mockResolvedValueOnce({ data: { ...second, withdrawn: true, version: 1 } });
    await click(root, '保存');
    expect(content(root)).toContain('来源已撤回，当前仅可核对');
    expect(content(root)).not.toContain('核对后继续编辑');
    expect(save()).toBeUndefined();
    expect(put).toHaveBeenCalledTimes(1);
    app.unmount();
  });

  it.each(['权限版本已变', '记录不可访问', '记录不存在', '详情不匹配', '字段已裁剪', '保存时撤权'])(
    '%s 时清空输入和旧列表，不恢复旧记录',
    async (failure) => {
      state.edit = true;
      put.mockRejectedValueOnce({ data: { code: failure === '保存时撤权' ? 30005 : 30038 } });
      const { app, root, open, field, nodes } = await mount();
      await open(1);
      field('数量')['onUpdate:value']('3');
      await settle();
      if (failure === '权限版本已变') permission.mockResolvedValueOnce({ data: 'next' });
      if (failure === '记录不可访问') get.mockRejectedValueOnce({ data: { code: 30005 } });
      if (failure === '记录不存在') get.mockRejectedValueOnce({ response: { status: 404 } });
      if (failure === '详情不匹配') get.mockResolvedValueOnce({ data: first });
      if (failure === '字段已裁剪') get.mockResolvedValueOnce({ data: { ...second, lines: [{ lineNo: '01' }] } });
      await click(root, '保存');
      expect(nodes('a-empty')[0].props.description).toContain('输入已清除');
      expect(nodes('grid')).toHaveLength(0);
      expect(nodes('record-panel')).toHaveLength(0);
      expect(put).toHaveBeenCalledTimes(1);
      app.unmount();
    }
  );

  it.each(['换号', '撤回字段修改权'])('回读途中%s，迟到的详情不展示、不恢复或重发原请求', async (event) => {
    state.edit = true;
    put.mockRejectedValueOnce({ data: { code: 30038 } });
    const { app, root, open, field, nodes, save } = await mount();
    await open(1);
    field('标题')['onUpdate:value']('旧账户的输入');
    await settle();
    let finish!: (data: unknown) => void;
    get.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const pending = save()!.onClick();
    await settle();
    expect(content(root)).toContain('正在核对访问权限');
    expect(content(root)).not.toContain('旧账户的输入');
    if (event === '换号') state.current = false;
    else state.locked.add('title');
    await settle();
    finish({ data: { ...second, version: 1 } });
    await pending;
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
    expect(nodes('record-panel')).toHaveLength(0);
    expect(nodes('grid')).toHaveLength(0);
    app.unmount();
  });
});
