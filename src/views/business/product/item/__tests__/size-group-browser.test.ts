import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Draft, ItemSize } from '/@/api/business/product/item/item-model';
import type { ProductSizeVO } from '/@/api/business/product/size-group/size-group-model';
import SizeBrowser from '../components/size-group-browser.vue';

const query = vi.hoisted(() => vi.fn());
const access = reactive({ active: true, edit: true, hidden: new Set<string>() });
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/api/business/product/size-group/size-group-api', () => ({ productSizeApi: { queryList: query } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => access.active, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: () => true,
    canViewField: (resource: string, key: string) => !access.hidden.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => access.edit && !access.hidden.has(resource + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const groupId = '90071992547409000';
const size = (id: string, code: string): ProductSizeVO => ({
  id, code, name: code + ' 码', groupId, version: 3, sizeSpec: '常规' + code, model2: '冬装' + code, cupModel: 'A', customerCode: 'C' + code, customerProductName: '内标' + code,
});
const s = size('90071992547409001', 'S');
const m = size('90071992547409002', 'M');
const l = size('90071992547409003', 'L');
const original = { id: '22', code: 'S', name: '已调整', sizeId: s.id, sortOrder: 1 };
const defer = () => {
  let resolve!: (value: { data: ProductSizeVO[] }) => void;
  const promise = new Promise<{ data: ProductSizeVO[] }>((r) => { resolve = r; });
  return { promise, resolve };
};
let close: () => void;
afterEach(() => close?.());
beforeEach(() => {
  query.mockReset().mockResolvedValue({ data: [s, m, l] });
  access.active = true;
  access.edit = true;
  access.hidden.clear();
});

async function mount(existing: ItemSize[] = [{ ...original }], readonly = false) {
  const root = node('root');
  const draft = reactive({ sizeGroupId: groupId, sizes: existing } as Draft);
  const cancel = vi.fn();
  const add = vi.fn();
  const app = renderer.createApp(SizeBrowser, { draft, readonly, onAdd: add, onCancel: cancel });
  for (const name of ['modal', 'button', 'input', 'tag', 'select', 'alert', 'empty', 'pagination']) app.component('a-' + name, container(name));
  app.component('a-table', defineComponent({
    setup: (_, { attrs, slots }) => () => {
      const columns = attrs.columns as object[];
      return h('table', attrs, [
        ...columns.flatMap((column) => slots.headerCell?.({ column }) || []),
        ...(attrs.dataSource as object[]).map((record) => h('tr', {}, columns.flatMap((column) => slots.bodyCell?.({ column, record }) || []))),
      ]);
    },
  }));
  app.mount(root);
  close = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find((n) => n.type === type)!.props;
  const table = () => find('table');
  const select = async (...ids: string[]) => { table()['row-selection'].onChange(ids); await settle(); };
  const confirm = async () => {
    await all(root).find((n) => n.type === 'button' && content(n).includes('带入所选'))!.props.onClick();
    await settle();
  };
  return { draft, root, find, cancel, add, table, select, confirm };
}

describe('款号组内尺码浏览框', () => {
  it('候选引用尺码档案行，不使用尺码组或款内行主键，确认后不复制来源动态列', async () => {
    const { table, select, confirm, add } = await mount();
    const field = table().columns.find((entry: { dataIndex: string }) => entry.dataIndex === 'ref.size.list');
    expect(field.companyDisplay(table().dataSource[1])).toBe('尺码 #' + m.id);
    await select(m.id);
    await confirm();
    const [size] = add.mock.calls[0][0];
    expect(size.sizeId).toBe(m.id);
    expect(size).not.toHaveProperty('rowExtensions');
    expect(Object.keys(size)).not.toContain(field.dataIndex);
  });
  it('双击行保留其他勾选并只核对一次，禁选行不触发', async () => {
    const { select, add, table } = await mount();
    const events = table()['custom-row'] ?? table().customRow;
    events(table().dataSource[0]).onDblclick({ detail: 2 });
    expect(query).toHaveBeenCalledTimes(1);
    await select(m.id);
    const row = events(table().dataSource[2]);
    row.onClick({ detail: 1 });
    row.onClick({ detail: 2 });
    row.onDblclick({ detail: 2 });
    await settle();
    expect(query).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenCalledOnce();
    expect(add.mock.calls[0][0].map((value: ItemSize) => value.code)).toEqual(['M', 'L']);
  });
  it('首次只浏览，禁选已有尺码和手填同编码，取消后不改变款码草稿', async () => {
    const rows = [{ ...original }, { code: ' M ', name: '手工中码', sortOrder: 2 }];
    const { table, root, add, cancel, draft, select } = await mount(rows);
    expect(query).toHaveBeenCalledWith({ groupId, disabledFlag: false });
    expect(table().dataSource).toHaveLength(3);
    expect(table()['row-selection'].selectedRowKeys).toEqual([]);
    expect(table()['row-selection'].getCheckboxProps(table().dataSource[0]).disabled).toBe(true);
    expect(content(root)).toContain('款码编码已存在');
    await select(s.id, m.id, l.id);
    expect(table()['row-selection'].selectedRowKeys).toEqual([l.id]);
    await click(root, '取消');
    expect(cancel).toHaveBeenCalledOnce();
    expect(add).not.toHaveBeenCalled();
    expect(draft.sizes).toHaveLength(2);
    expect(draft.sizes[0]).toEqual(original);
  });
  it('仅授权一个扩展型号时仍能显式选取，不会带入无权限的常规号型', async () => {
    access.hidden = new Set(['productSize.sizeSpec', 'productSize.model1', 'productSize.model3', 'productSize.model4']);
    const { select, find, add, confirm, table } = await mount();
    expect(table().dataSource[1].spec).toBeUndefined();
    expect(find('select').options).toEqual([{ label: '型号 2', value: 'model2' }]);
    find('select')['onUpdate:value']('model2');
    await select(m.id);
    await confirm();
    expect(add).toHaveBeenCalledWith([expect.objectContaining({ sizeId: m.id, sizeSpec: '冬装M' })]);
  });
  it('只带入显式勾选的行，统一采用所选型号，不改原值', async () => {
    const { select, find, add, confirm, draft } = await mount();
    find('select')['onUpdate:value']('model2');
    await select(l.id);
    await confirm();
    expect(query).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenCalledWith([expect.objectContaining({ sizeId: l.id, sizeSpec: '冬装L', customerCode: 'CL', sortOrder: 2 })]);
    expect(draft.sizes).toEqual([original]);
  });
  it('搜索后全选仅取可用结果，显示可逐个移除的跨搜索已选清单，按原尺码顺序追加', async () => {
    const { select, find, add, confirm, root } = await mount();
    await select(l.id);
    find('input')['onUpdate:value']('常规M');
    await settle();
    await click(root, '全选当前结果（1）');
    expect(all(root).filter((n) => n.type === 'tag')).toHaveLength(2);
    await confirm();
    expect(add.mock.calls[0][0].map((row: ItemSize) => row.code)).toEqual(['M', 'L']);
  });
  it('全量过滤后再分页，取消勾选不会补回其他项', async () => {
    const many = Array.from({ length: 65 }, (_, i) => size('S' + i, '批' + i));
    query.mockResolvedValue({ data: many });
    const { find, root, table, select, confirm, add } = await mount([]);
    await select('S1');
    find('pagination').onChange(1, 20);
    await settle();
    find('pagination').onChange(2, 20);
    await settle();
    expect(table().dataSource[0].id).toBe('S20');
    await select('S1', 'S21');
    all(root).find((n) => n.type === 'tag')!.props.onClose({ preventDefault() {} });
    await settle();
    await confirm();
    expect(add.mock.calls[0][0].map((row: ItemSize) => row.sizeId)).toEqual(['S21']);
  });
  it('在途取消、切组或撤权不会把旧组结果写入', async () => {
    const release = defer();
    const { root, select, confirm, draft, add, cancel } = await mount();
    await select(m.id);
    query.mockReturnValueOnce(release.promise);
    const pending = confirm();
    await click(root, '取消');
    draft.sizeGroupId = 'another';
    await settle();
    release.resolve({ data: [s, m, l] });
    await pending;
    expect(cancel).toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });
  it.each(['切换尺码组', '撤销编辑权', '切换会话', '新增同编码款码'])('核对期间%s，整批均不写入', async (mode) => {
    const { select, confirm, draft, add } = await mount();
    const release = defer();
    await select(l.id, m.id);
    query.mockReturnValueOnce(release.promise);
    const pending = confirm();
    if (mode === '切换尺码组') draft.sizeGroupId = 'next';
    if (mode === '撤销编辑权') access.edit = false;
    if (mode === '切换会话') access.active = false;
    if (mode === '新增同编码款码') draft.sizes.push({ code: 'L', name: '新值', sortOrder: 2 });
    await settle();
    release.resolve({ data: [s, m, l] });
    await pending;
    expect(add).not.toHaveBeenCalled();
  });
  it.each([{ version: 5 }, { disabledFlag: true }, { groupId: 'other' }, { code: 'B' }, { sizeSpec: '更改' }])('已选来源变动 %j 时不写入其他行', async (change) => {
    const { select, confirm, add } = await mount();
    await select(l.id, m.id);
    query.mockResolvedValue({ data: [s, m, { ...l, ...change }] });
    await confirm();
    expect(add).not.toHaveBeenCalled();
  });
  it('保留无权字段的边界，不把号型、客户码和杯型带进目标', async () => {
    access.hidden = new Set(['productSize.model2','productSize.sizeSpec','productItemSize.customerCode','productSize.cupModel']);
    const { select, table, confirm, add } = await mount();
    expect(table().dataSource[1]).toMatchObject({ spec: undefined, cupModel: undefined, customerCode: undefined });
    await select(m.id);
    await confirm();
    expect(add.mock.calls[0][0][0]).toMatchObject({ sizeSpec: undefined, customerCode: undefined, cupModel: undefined });
  });
  it('停用、其他组、缺名称、重复编码和越权主键不能勾选', async () => {
    query.mockResolvedValue({ data: [s, { ...m, disabledFlag: true }, { ...l, groupId: 'other' }, size('44', 'S'), { ...l, id: '45', name: null }] });
    const { select, table, confirm, add } = await mount([]);
    await select(s.id, m.id, l.id, '44', '45', 'nonexistent');
    expect(table()['row-selection'].selectedRowKeys).toEqual([]);
    await confirm();
    expect(add).not.toHaveBeenCalled();
  });
  it('只读不读取组内候选', async () => {
    const { cancel } = await mount([], true);
    expect(query).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });
  it('加载失败可重试，确认失败与重复点击均不追加', async () => {
    query.mockRejectedValueOnce(new Error());
    const { root, table, select, confirm, add } = await mount();
    expect(table().dataSource).toEqual([]);
    await click(root, '重新读取');
    await select(m.id);
    query.mockRejectedValueOnce(new Error());
    await Promise.all([confirm(), confirm()]);
    expect(query).toHaveBeenCalledTimes(3);
    expect(add).not.toHaveBeenCalled();
  });
});
