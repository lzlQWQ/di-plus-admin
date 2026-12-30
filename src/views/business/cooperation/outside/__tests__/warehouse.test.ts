import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Outside from '../list.vue';

const mocks = vi.hoisted(() => ({ get: vi.fn(), download: vi.fn(), open: vi.fn(), denied: new Set<string>(), capture: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.get, getDownload: mocks.download }));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: container('report-note') }));
vi.mock('/@/components/business/report-note/notes', () => ({
  useReportNote: () => ({
    columns: { value: [] },
    params: (input: object) => input,
    reset: () => undefined,
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: mocks.capture } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !mocks.denied.has(key),
    canViewField: (module: string, key: string) => !mocks.denied.has(module + '.' + key),
    canEditField: (module: string, key: string) => !mocks.denied.has(module + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('@ant-design/icons-vue', () => ({
  SearchOutlined: () => null,
  ReloadOutlined: () => null,
  DownOutlined: () => null,
  UpOutlined: () => null,
  DownloadOutlined: () => null,
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup: (_, ctx) => () => h('panel', ctx.attrs, [ctx.slots.default?.(), ctx.slots.footer?.({ close: ctx.attrs.onClose })]),
  }),
}));
vi.mock('/@/components/business/cooperation/form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ open: (data: object) => mocks.open(ctx.attrs.kind, data) });
      return () => h('editor', ctx.attrs);
    },
  }),
}));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({
    schema: ref(),
    filters: ref({}),
    searchable: ref([{}]),
    columns: ref([{ title: '跟单标记', dataIndex: 'trace', headerFilterGroup: 'cooperationFabricpick' }]),
    display: () => '样例',
    activeCount: ref(0),
  }),
}));
const first = {
  id: '9007199254740993001',
  documentId: '9007199254740993002',
  number: 'MR-01',
  kind: 'fabricpick',
  materialName: '斜纹布',
  quantity: '10.00000000',
  available: '1.1E-7',
};
const zero = { ...first, id: '9007199254740993003', number: 'MR-02', available: '0.00000000' };
const data = { data: { list: [first, zero], total: 45 } };
const flow = { data: { list: [{ id: '9007199254740993005', delta: '-3' }], total: 1 } };
let cleanup: (() => void) | undefined;
async function mount() {
  const app = renderer.createApp(Outside);
  app.directive('privilege', {});
  for (const key of [
    'form',
    'form-item',
    'row',
    'card',
    'button',
    'input',
    'select',
    'range-picker',
    'checkbox',
    'space',
    'pagination',
    'alert',
    'empty',
    'typography-text',
  ]) {
    app.component('a-' + key, container(key));
  }
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const find = (name: string, index = 0) => all(root).filter((n) => n.type === name)[index]?.props;
  const findButton = (label: string) => all(root).find((n) => n.type === 'button' && content(n).trim() === label)?.props;
  const choose = async (index: number) => {
    const table = find('table');
    table.rowSelection.onChange([table['data-source'][index].id]);
    await settle();
  };
  const changeKind = async (value: string) => {
    find('select')['onUpdate:value'](value);
    find('select').onChange(value);
    await settle();
  };
  return { root, find, findButton, choose, changeKind };
}
beforeEach(() => {
  mocks.denied.clear();
  mocks.get.mockReset().mockImplementation(async (url: string) => (url.endsWith('events') ? flow : data));
});
afterEach(() => cleanup?.());

describe('外协在外库存台账', () => {
  it('保存备注后按原领料行主键保留目标，重排取新版本，移出范围不改选其他行', async () => {
    const { find, choose } = await mount();
    await choose(1);
    const refresh = find('report-note')['refresh-after-save'];
    const latest = { ...zero, note: { version: 1 } };
    mocks.get.mockResolvedValueOnce({ data: { list: [latest, first], total: 2 } });
    await refresh();
    expect(find('report-note').row).toMatchObject(latest);
    mocks.get.mockResolvedValueOnce({ data: { list: [first], total: 1 } });
    await refresh();
    expect(find('report-note').row).toBeUndefined();
  });
  it('单一领料类型下按原单排序，导出保持顺序，切换来源时清空', async () => {
    const { root, find, changeKind } = await mount();
    await changeKind('fabricpick');
    const table = find('table');
    table.query.headerSort = { field: 'fabricpick.trace', asc: false };
    table.onQueryChange();
    await settle();
    const order = { kind: 'fabricpick', sourceSort: 'trace', sourceAsc: false };
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/cooperation/outside/page', expect.objectContaining(order));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/cooperation/outside/exports', expect.objectContaining(order));
    await changeKind('accessorypick');
    expect(mocks.get.mock.lastCall?.[1].sourceSort).toBeUndefined();
  });
  it('跨页排序与导出使用相同表头，切换领料来源会清空表头', async () => {
    const { root, find, changeKind } = await mount();
    const table = find('table');
    expect(table.columns.find((column: { dataIndex: string }) => column.dataIndex === 'available').headerQuery).toBe(true);
    const headers = { headerFilters: [{ field: 'factoryName', value: '星云' }], headerSort: { field: 'available', asc: false } };
    Object.assign(table.query, headers);
    table.onQueryChange();
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/cooperation/outside/page', expect.objectContaining({ ...headers, pageNum: 1 }));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/cooperation/outside/exports', expect.objectContaining(headers));
    await changeKind('fabricpick');
    expect(find('table').query).toMatchObject({ headerFilters: undefined, headerSort: undefined });
  });
  it('组合查询后翻页与导出沿用查询快照，重置保留每页条数', async () => {
    const { root, find } = await mount();
    find('input')['onUpdate:value'](' 0001 ');
    find('input', 1)['onUpdate:value']('星云');
    find('input', 2)['onUpdate:value']('A仓');
    find('checkbox')['onUpdate:checked'](true);
    find('range-picker').onChange(null, ['2026-12-01', '2026-12-28']);
    await settle();
    find('input')['onUpdate:value']('待查询');
    find('pagination').onChange(1, 20);
    await settle();
    find('pagination').onChange(2, 20);
    await settle();
    const query = {
      keyword: '0001',
      factory: '星云',
      warehouse: 'A仓',
      hideZero: true,
      dateStart: '2026-12-01',
      dateEnd: '2026-12-28',
      pageSize: 20,
    };
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/cooperation/outside/page', { ...query, pageNum: 2 });
    await click(root, '导出');
    expect(mocks.download).toHaveBeenCalledWith('/admin/cooperation/outside/exports', { ...query, pageNum: 1 });
    await click(root, '重置');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/cooperation/outside/page', { pageNum: 1, pageSize: 20 });
  });
  it('从勾选行转退料与核销，保留长主键，不提交库存快照，零可用量禁止转单', async () => {
    const { root, choose, findButton } = await mount();
    await choose(0);
    await click(root, '查看领料单');
    expect(mocks.open).toHaveBeenLastCalledWith(first.kind, { id: first.documentId, readOnly: true });
    await click(root, '转退料单');
    const source = { sourceId: first.documentId, sourceName: first.number, sourceLineId: first.id };
    expect(mocks.open).toHaveBeenLastCalledWith('refund', source);
    await click(root, '转用料核销单');
    expect(mocks.open).toHaveBeenLastCalledWith('consume', source);
    await choose(1);
    expect(findButton('转退料单')?.disabled).toBe(true);
    expect(findButton('转用料核销单')?.disabled).toBe(true);
  });
  it('在外流水按领料行切换，明细不展示主键，数值去除末尾零且保留小数精度', async () => {
    const { root, choose, find } = await mount();
    await choose(0);
    await click(root, '在外流水');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/cooperation/outside/events', expect.objectContaining({ lineId: first.id }));
    expect(content(root)).toContain('0.00000011');
    expect(content(root)).not.toContain('10.000');
    expect(content(root)).not.toContain(first.id);
    expect(find('table', 1).columns.some((c: { dataIndex: string }) => c.dataIndex === 'id')).toBe(false);
    find('panel').navigation.next();
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/cooperation/outside/events', expect.objectContaining({ lineId: zero.id }));
    expect(content(root)).not.toContain('0.00000011');
    await click(root, '关闭');
    expect(find('panel')).toBeUndefined();
  });
  it('每次切换领料类型隔离相应的动态列与动态筛选', async () => {
    const { find, changeKind } = await mount();
    await changeKind('fabricpick');
    find('filters').onChange('{"trace":["0"]}');
    find('form').onFinish();
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith(
      '/admin/cooperation/outside/page',
      expect.objectContaining({ kind: 'fabricpick', extensionFilter: '{"trace":["0"]}' })
    );
    expect(find('table').columns).toContainEqual(expect.objectContaining({ dataIndex: 'fabricpick.trace' }));
    await changeKind('accessoryissue');
    expect(mocks.get.mock.calls.at(-1)?.[1]).not.toHaveProperty('extensionFilter');
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'fabricpick.trace' }));
  });
  it('角色缺少原单、可用量和导出时，限制来源选项、转单和流水展示', async () => {
    mocks.denied
      .add('cooperationOutside.available')
      .add('cooperationOutside.delta')
      .add('cooperation:outside:export')
      .add('cooperation:material:query');
    const { root, find, choose } = await mount();
    expect(find('select').options.map((o: { value: string }) => o.value)).toEqual(['fabricpick', 'accessorypick']);
    expect(content(root)).not.toContain('转退料单');
    expect(content(root)).not.toContain('导出');
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'available' }));
    await choose(0);
    await click(root, '在外流水');
    expect(content(root)).not.toContain('0.00000011');
    expect(find('table', 1).columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'delta' }));
  });
  it('目标新增字段和转单权分别校验，不允许借台账创建无权单据', async () => {
    mocks.denied.add('cooperationRefundCreate.quantity').add('cooperation:consume:transfer');
    const { root } = await mount();
    expect(content(root)).not.toContain('转退料单');
    expect(content(root)).not.toContain('转用料核销单');
    expect(content(root)).toContain('查看领料单');
  });
  it('无台账查询权不发请求', async () => {
    mocks.denied.add('cooperation:outside:query');
    await mount();
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it('缺少领料数量和库存批次权限时不允许从该类型或批号筛选，无流水字段权不展示流水入口', async () => {
    mocks.denied.add('cooperationFabricpick.quantity').add('supply:inbound:inventory');
    for (const key of ['eventTime', 'actionName', 'delta', 'runningBalance']) mocks.denied.add('cooperationOutside.' + key);
    const { root, find } = await mount();
    expect(find('select').options.map((o: { value: string }) => o.value)).not.toContain('fabricpick');
    expect(find('input').placeholder).not.toContain('批号');
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'batch' }));
    expect(content(root)).not.toContain('在外流水');
  });
  it('切换领料行后旧流水响应迟到不能覆盖当前明细', async () => {
    const { root, find, choose } = await mount();
    let release!: (value: typeof flow) => void;
    mocks.get.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        })
    );
    await choose(0);
    await click(root, '在外流水');
    find('panel').navigation.next();
    await settle();
    release({ data: { total: 1, list: [{ id: 'old', delta: '92' }] } });
    await settle();
    expect(find('table', 1)['data-source']).toEqual(flow.data.list);
  });
  it('请求失败后不保留旧明细，不允许导出；刷新后可恢复', async () => {
    const { find, findButton } = await mount();
    mocks.get.mockRejectedValueOnce(new Error('failed'));
    await find('operator').refresh();
    await settle();
    expect(find('alert')).toBeDefined();
    expect(findButton('导出')?.disabled).toBe(true);
    expect(find('table')).toBeUndefined();
    await find('operator').refresh();
    await settle();
    expect(find('table')['data-source']).toEqual(data.data.list);
  });
});
