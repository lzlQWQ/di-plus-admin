/** 仓库档案联动、字段与提交约束 @author lzl */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, type Component } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { updateImportCell, buildImportRows } from '/@/components/support/excel-import/state';
import { warehouseColumns, warehouseImportColumns } from '/@/constants/business/basic/warehouse/warehouse-const';
import { locationColumns, locationImportColumns } from '/@/constants/business/basic/location/location-const';
import WarehouseList from '../list.vue';
import WarehouseForm from '../form.vue';
import LocationForm from '../../location/form.vue';
import LocationList from '../../location/list.vue';
import RecordHeader from '/@/components/framework/record-list/record-header.vue';

const state = vi.hoisted(() => ({
  pageFields: vi.fn(),
  saveFields: vi.fn(),
  denied: new Set<string>(),
  current: true,
  revision: undefined as { value: number } | undefined,
  validate: vi.fn(),
  warn: vi.fn(),
  restore: vi.fn(async () => {}),
  warehouse: { queryTree: vi.fn(), queryDetail: vi.fn(), create: vi.fn(), update: vi.fn(), order: vi.fn(), delete: vi.fn(), move: vi.fn() },
  location: { queryPage: vi.fn(), queryDetail: vi.fn(), create: vi.fn(), update: vi.fn(), updateStatus: vi.fn(), updateEmptyBox: vi.fn(), move: vi.fn() },
  accessory: vi.fn(),
  manual: { queryListByRelation: vi.fn(), queryUserDetail: vi.fn() },
}));
vi.mock('/@/lib/axios', () => ({ getRequest: state.pageFields, putRequest: state.saveFields }));
vi.mock('vue-router', () => ({ useRoute: () => ({ meta: { id: '592' } }) }));
vi.mock('/@/api/business/basic/warehouse/warehouse-api', () => ({ warehouseApi: state.warehouse }));
vi.mock('/@/api/business/basic/location/location-api', () => ({ locationApi: state.location }));
vi.mock('/@/api/business/material/item/item-api', () => ({ materialAccessoryApi: { queryPage: state.accessory } }));
vi.mock('/@/api/support/help-doc-api', () => ({ helpDocApi: state.manual }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: () => state.current,
  readSaveFailure: (error: unknown) => error,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [] }) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    get permissionVersion() {
      return state.revision?.value;
    },
    administratorFlag: false,
    hasPermission: (key: string) => !state.denied.has(key),
    canViewField: (domain: string, key: string) => !state.denied.has(domain + '.' + key),
    canEditField: (domain: string, key: string) => !state.denied.has(domain + '.' + key + '.edit'),
  }),
}));
vi.mock('ant-design-vue', () => ({
  Input: 'extra-text',
  message: { success: vi.fn(), warning: state.warn, info: vi.fn() },
  theme: { useToken: () => ({ token: { value: {} } }) },
  Modal: {},
}));
vi.mock('@ant-design/icons-vue', () => ({ FilterFilled: () => null, SortAscendingOutlined: () => null, SortDescendingOutlined: () => null, SwapOutlined: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: {
    render() {
      return h('table');
    },
  },
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({
  default: {
    render() {
      return h('operator');
    },
  },
}));
vi.mock('/@/components/support/excel-import/ExcelImport.vue', () => ({
  default: {
    render() {
      return h('import');
    },
  },
}));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({
  default: {
    render() {
      return h('boolean');
    },
  },
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({
  default: {
    render() {
      return h('enum');
    },
  },
}));
vi.mock('/@/components/support/dict-select/index.vue', () => ({
  default: {
    render() {
      return h('dict');
    },
  },
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({
  default: {
    render() {
      return h('common');
    },
  },
}));
vi.mock('/@/components/business/archive-tab-bar.vue', () => ({
  default: {
    render() {
      return h('tabs');
    },
  },
}));
vi.mock('/@/components/business/archive-summary.vue', () => ({
  default: {
    render() {
      return h('summary');
    },
  },
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: {
    inheritAttrs: false,
    setup(_: unknown, { attrs, slots, expose }: import('vue').SetupContext) {
      expose({ resetChanges: vi.fn(), requestClose: () => true, captureScroll: () => state.restore });
      return () => (attrs.open ? h('panel', attrs, [slots.sections?.(), slots.default?.(), slots.footer?.({ close: vi.fn() })]) : null);
    },
  },
}));
const { warehouse, location, manual } = state;
const stores = [
  { id: '1', root: true },
  { id: '2', name: '一仓', parentId: '1', version: 1 },
  { id: '3', name: '二仓', parentId: '1', version: 4 },
];
const page = (id: string) => ({ data: { list: [{ id, version: 6, name: '库位' + id }], total: 1 } });
const cleanups: (() => void)[] = [];
beforeEach(() => {
  state.current = true;
  state.revision = ref(0);
  state.pageFields.mockResolvedValue({ data: { fields: [], appearance: { formHidden: [] } } });
  state.denied.clear();
  warehouse.queryTree.mockResolvedValue({ data: stores });
  warehouse.queryDetail.mockImplementation(async (id: string) => ({ data: stores.find((record) => record.id === id) }));
  location.queryPage.mockResolvedValue(page('20'));
  location.queryDetail.mockImplementation(async (id: string) => ({ data: page(id).data.list[0] }));
  state.accessory.mockResolvedValue({ data: { list: [], total: 0 } });
  manual.queryListByRelation.mockResolvedValue({ data: [{ id: '12' }] });
  manual.queryUserDetail.mockResolvedValue({ data: { title: '操作手册', contentHtml: '查看库位' } });
});
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});
function elements(root: TestNode, type: string) {
  return all(root).filter((item) => item.type === type);
}
async function mount(component: Component, props: Record<string, unknown> = {}) {
  const root = node('root');
  const instance = ref();
  const app = renderer.createApp({ render: () => h(component, { ...props, ref: instance }) });
  app.directive('privilege', {});
  for (const name of 'radio-group radio-button radio row form-item input space button card alert tag modal select empty pagination result spin textarea input-number checkbox popover'.split(
    ' '
  ))
    app.component('a-' + name, container(name));
  for (const name of 'collapse collapse-panel drawer list list-item skeleton switch tab-pane tabs typography-text'.split(' '))
    app.component('a-' + name, container(name));
  app.component(
    'a-form',
    defineComponent({
      setup(_, ctx) {
        ctx.expose({ validateFields: state.validate, clearValidate: vi.fn() });
        return () => h('form', ctx.attrs, ctx.slots.default?.());
      },
    })
  );
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  return { root, instance, table: (n = 0) => elements(root, 'table')[n].props, panel: () => elements(root, 'panel')[0].props };
}
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
describe('仓库与直属库位', () => {
  it('父层静默刷新仓库后保留详情，再次保存使用最新版本', async () => {
    const { root, table, panel } = await mount(WarehouseList);
    table()['custom-row'](table()['data-source'][0].children[0]).onDblclick({});
    await settle();
    const first = { ...stores[1], name: '一仓调整', version: 8 };
    warehouse.queryDetail.mockResolvedValueOnce({ data: first });
    warehouse.queryTree.mockImplementation(async (query) => ({ data: query?.purpose ? stores : [stores[0], first, stores[2]] }));
    panel().draft.name = first.name;
    await click(root, '保存');
    expect(warehouse.update).toHaveBeenCalledWith({ id: '2', version: 1, name: first.name });
    expect(table()['data-source'][0].children[0].name).toBe(first.name);
    expect(panel().draft.name).toBe(first.name);
    expect(panel().open).toBe(true);
    panel().draft.name = '一仓复核';
    warehouse.queryDetail.mockResolvedValueOnce({ data: { ...first, version: 10, name: '一仓复核' } });
    await click(root, '保存');
    expect(warehouse.update).toHaveBeenLastCalledWith({ id: '2', version: 8, name: '一仓复核' });
    expect(state.restore).toHaveBeenCalledTimes(2);
  });
  it('仓库开关说明仅随有权查看的字段显示', async () => {
    state.denied.add('basicWarehouse.isNegative');
    const { instance, root } = await mount(WarehouseForm, { parents: stores });
    await instance.value.showModal('3');
    await settle();
    expect(content(root)).toContain('订单结案限制物料业务');
    expect(content(root)).not.toContain('批次库存不足仍禁止过账');
  });
  it('切仓清选择，延迟响应不覆盖新仓，双击只打开当前库位', async () => {
    const { root, table } = await mount(WarehouseList);
    const old = pending<ReturnType<typeof page>>();
    table(1).rowSelection.onChange(['20']);
    await settle();
    expect(content(root)).toContain('已选 1 条');
    location.queryPage.mockReturnValueOnce(old.promise).mockResolvedValueOnce(page('30'));
    elements(root, 'pagination')[0].props.onChange(2, location.queryPage.mock.calls[0][0].pageSize);
    await settle();
    const row = table()['data-source'][0].children[1];
    table()['custom-row'](row).onClick({ detail: 1 });
    await settle();
    expect(location.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ warehouseId: '3', pageNum: 1 }));
    old.resolve(page('21'));
    await settle();
    expect(table(1)['data-source'][0].id).toBe('30');
    expect(content(root)).toContain('已选 0 条');
    expect(warehouse.queryDetail).not.toHaveBeenCalled();
    table(1).customRow(table(1)['data-source'][0]).onDblclick({});
    await settle();
    expect(location.queryDetail).toHaveBeenCalledWith('30');
  });
  it('仓库换序传当前记录与相邻版本，根节点只允许新建下级', async () => {
    const { root, table } = await mount(WarehouseList);
    await click(root, '下移');
    expect(warehouse.order).toHaveBeenCalledWith({ id: '2', version: 1, direction: 'DOWN', adjacentId: '3', adjacentVersion: 4 });
    const before = location.queryPage.mock.calls.length;
    table()['custom-row'](table()['data-source'][0]).onClick({ detail: 1 });
    await settle();
    expect(location.queryPage).toHaveBeenCalledTimes(before);
    expect(elements(root, 'table')).toHaveLength(1);
    const buttons = elements(root, 'button');
    expect(buttons.find((button) => content(button) === '新建')?.props.disabled).toBe(false);
    for (const action of ['详情', '移动', '上移', '下移', '删除'])
      expect(buttons.find((button) => content(button) === action)?.props.disabled).toBe(true);
  });
  it('定位一仓、只勾二仓，新建下级默认继承二仓', async () => {
    const { root, table } = await mount(WarehouseList);
    table()['row-selection'].onChange(['3']);
    await settle();
    await click(root, '新建');
    const draft = elements(root, 'panel').find((item) => item.props.draft?.parentId)?.props.draft;
    expect(draft?.parentId).toBe('3');
    expect(warehouse.create).not.toHaveBeenCalled();
  });
  it('定位一仓、只勾二仓，库位仍显示一仓，上移只提交二仓及其相邻版本', async () => {
    const { root, table } = await mount(WarehouseList);
    table()['row-selection'].onChange(['3']);
    await settle();
    expect(location.queryPage).toHaveBeenCalledOnce();
    expect(location.queryPage).toHaveBeenCalledWith(expect.objectContaining({ warehouseId: '2' }));
    await click(root, '上移');
    expect(warehouse.order).toHaveBeenCalledWith({ id: '3', version: 4, direction: 'UP', adjacentId: '2', adjacentVersion: 1 });
  });
  it.each([false, true])('删除确认中展示所勾仓库，提交前重新检查权限（已撤权 %s）', async (revoked) => {
    const { root, table } = await mount(WarehouseList);
    table()['row-selection'].onChange(['3']);
    await settle();
    await click(root, '删除');
    const confirmation = () => elements(root, 'modal').find((item) => item.props.title === '删除仓库' && item.props.open)!;
    expect(content(confirmation())).toContain('二仓');
    expect(content(confirmation())).not.toContain('一仓');
    if (revoked) state.denied.add('basic:warehouse:delete');
    await click(confirmation(), '删除');
    if (revoked) expect(warehouse.delete).not.toHaveBeenCalled();
    else expect(warehouse.delete).toHaveBeenCalledExactlyOnceWith({ id: '3', version: 4 });
  });
  it('多勾禁用单条工具，显式双击仍打开命中的仓库', async () => {
    const { root, table } = await mount(WarehouseList);
    table()['row-selection'].onChange(['2', '3']);
    await settle();
    for (const text of ['新建', '详情', '移动', '删除', '上移', '下移']) {
      expect(elements(root, 'button').find((item) => content(item).trim() === text)?.props.disabled).toBe(true);
    }
    table()['custom-row'](table()['data-source'][0].children[1]).onDblclick({});
    await settle();
    expect(warehouse.queryDetail).toHaveBeenCalledWith('3');
  });
  it('勾选二仓后移动，确认只提交二仓与候选的新上级', async () => {
    const { root, table } = await mount(WarehouseList);
    table()['row-selection'].onChange(['3']);
    await settle();
    await click(root, '移动');
    const dialog = elements(root, 'modal').find((item) => item.props.title === '移动仓库' && item.props.open)!;
    expect(content(dialog)).toContain('二仓');
    const select = elements(dialog, 'select')[0];
    expect(select.props.options).toEqual([{ value: '2', label: '一仓' }]);
    select.props['onUpdate:value']('2');
    await settle();
    warehouse.queryTree.mockResolvedValue({ data: [stores[0], stores[1], { ...stores[2], parentId: '2', version: 12 }] });
    await click(dialog, '确定');
    expect(warehouse.move).toHaveBeenCalledExactlyOnceWith({ id: '3', version: 4, targetParentId: '2' });
    expect(dialog.props.open).toBe(true);
    expect(elements(dialog, 'select')[0].props.disabled).toBe(false);
    elements(dialog, 'select')[0].props['onUpdate:value']('1');
    await settle();
    warehouse.queryTree.mockResolvedValue({ data: [stores[0], stores[1], { ...stores[2], version: 17 }] });
    await click(dialog, '确定');
    expect(warehouse.move).toHaveBeenLastCalledWith({ id: '3', version: 12, targetParentId: '1' });
    expect(dialog.props.open).toBe(true);
  });
  it('收起无关分支保留二仓勾选，移动时排除乱序返回的子孙仓库', async () => {
    const data = [
      ...stores,
      { id: '6', name: '二仓孙仓', parentId: '5', version: 1 },
      { id: '5', name: '二仓子仓', parentId: '3', version: 1 },
      { id: '4', name: '一仓子仓', parentId: '2', version: 1 },
    ];
    warehouse.queryTree.mockResolvedValue({ data });
    const { root, table } = await mount(WarehouseList);
    table()['row-selection'].onChange(['3']);
    await settle();
    table().onExpandedRowsChange(['1', '3']);
    await settle();
    expect(table()['row-selection'].selectedRowKeys).toEqual(['3']);
    await click(root, '移动');
    const modal = elements(root, 'modal').find((item) => item.props.open)!;
    expect(content(modal)).toContain('二仓');
    expect(elements(modal, 'select')[0].props.options.map((option: { value: string }) => option.value)).toEqual(['2', '4']);
  });
  it('收起树节点后清除隐藏的目标与库位，不允许从旧选择触发删除', async () => {
    const { root, table } = await mount(WarehouseList);
    table()['row-selection'].onChange(['3']);
    await settle();
    table().onExpandedRowsChange([]);
    await settle();
    expect(table()['row-selection'].selectedRowKeys).toEqual([]);
    expect(elements(root, 'button').find((item) => content(item).trim() === '删除')?.props.disabled).toBe(true);
    expect(elements(root, 'table')).toHaveLength(1);
  });
  it('列设置恢复时再次过滤无权列，来源标签不可见时不显示关联列', async () => {
    state.denied.add('basicWarehouse.remark').add('customer.code').add('customer.name');
    const { root, table } = await mount(WarehouseList);
    elements(root, 'operator')[0].props['onUpdate:modelValue'](warehouseColumns);
    elements(root, 'operator')[1].props['onUpdate:modelValue'](locationColumns);
    await settle();
    expect(table().columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'remark' }));
    expect(table(1).columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'customers' }));
  });
  it('双击业务仓可看详情，无修改权时只读，无来源权限不请求', async () => {
    state.denied.add('basic:warehouse:update').add('basic:location:query').add('customer:archive:query');
    const { root, table } = await mount(WarehouseList);
    table()['custom-row'](table()['data-source'][0].children[0]).onDblclick({});
    await settle();
    expect(warehouse.queryDetail).toHaveBeenCalledWith('2');
    expect(warehouse.queryTree).toHaveBeenCalledOnce();
    expect(location.queryPage).not.toHaveBeenCalled();
    expect(content(root)).not.toContain('保存');
    expect(elements(root, 'common').map((item) => item.props.type)).not.toContain('customer');
  });
  it('账号切换后旧查询不进入页面', async () => {
    const request = pending<ReturnType<typeof page>>();
    location.queryPage.mockReturnValueOnce(request.promise);
    const { table } = await mount(WarehouseList);
    state.current = false;
    request.resolve(page('30'));
    await settle();
    expect(table(1)['data-source']).toEqual([]);
  });
  it('批量失败保留勾选，取消不发送，再次确认只送当前仓和版本', async () => {
    const { root, table } = await mount(WarehouseList);
    table(1).rowSelection.onChange(['20']);
    await settle();
    await click(root, '批量停用');
    const modal = () => elements(root, 'modal').find((item) => item.props.open)!;
    await click(modal(), '取消');
    expect(location.updateStatus).not.toHaveBeenCalled();
    location.updateStatus.mockRejectedValueOnce({ code: 30001 });
    await click(root, '批量停用');
    await click(modal(), '确定');
    expect(location.updateStatus).toHaveBeenCalledWith({ warehouseId: '2', rows: [{ id: '20', version: 6 }], enabled: false });
    expect(content(root)).toContain('已选 1 条');
    await click(root, '批量是否空箱');
    elements(modal(), 'radio-group')[0].props['onUpdate:value'](false);
    await settle();
    await click(modal(), '确定');
    expect(location.updateEmptyBox).toHaveBeenCalledWith(expect.objectContaining({ emptyBox: false }));
  });
  it('跨仓移动库位后留在结果窗，禁用原仓库的版本和重复请求', async () => {
    const { root, table } = await mount(LocationList, { warehouseId: '2' });
    table().rowSelection.onChange(['20']);
    await settle();
    await click(root, '移动');
    const modal = () => elements(root, 'modal').find((item) => item.props.open)!;
    elements(modal(), 'select')[0].props['onUpdate:value']('3');
    await settle();
    location.queryPage.mockResolvedValueOnce({ data: { list: [], total: 0 } });
    await click(modal(), '确定');
    expect(location.move).toHaveBeenCalledExactlyOnceWith({ warehouseId: '2', rows: [{ id: '20', version: 6 }], targetWarehouseId: '3' });
    expect(elements(modal(), 'select')[0].props.disabled).toBe(true);
    expect(elements(modal(), 'alert')[0].props.message).toContain('目标仓库');
    expect(content(modal())).toContain('关闭');
  });
  it('空箱设置保留勾选与对话框，可用回读版本再次修改', async () => {
    const { root, table } = await mount(LocationList, { warehouseId: '2' });
    table().rowSelection.onChange(['20']);
    await settle();
    await click(root, '批量是否空箱');
    const modal = () => elements(root, 'modal').find((item) => item.props.open)!;
    for (const value of [true, false]) {
      elements(modal(), 'radio-group')[0].props['onUpdate:value'](value);
      await settle();
      const row = { ...page('20').data.list[0], version: value ? 11 : 17, isEmptyBox: value };
      location.queryPage.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
      await click(modal(), '确定');
      expect(location.updateEmptyBox).toHaveBeenLastCalledWith({
        warehouseId: '2', rows: [{ id: '20', version: value ? 6 : 11 }], emptyBox: value,
      });
      expect(modal().props.open).toBe(true);
      expect(elements(modal(), 'button').find((el) => content(el) === '确定')?.props.disabled).toBe(true);
    }
  });
  it('库位详情取勾选的第二行，保留当前所属仓库', async () => {
    const list = [page('20').data.list[0], page('21').data.list[0]];
    location.queryPage.mockResolvedValueOnce({ data: { list, total: 2 } });
    location.queryDetail.mockResolvedValueOnce({ data: list[1] });
    const { root, table } = await mount(LocationList, { warehouseId: '2' });
    table().customRow(list[0]).onClick({ detail: 1 });
    await settle();
    table().rowSelection.onChange(['21']);
    await settle();
    await click(root, '详情');
    expect(location.queryDetail).toHaveBeenCalledWith('21');
  });
  it('确认中库位版本变化，不用新版本代替原记录提交', async () => {
    const { root, table } = await mount(LocationList, { warehouseId: '2' });
    table().rowSelection.onChange(['20']);
    await settle();
    await click(root, '批量停用');
    table()['data-source'][0].version++;
    await click(elements(root, 'modal').find((item) => item.props.open)!, '确定');
    expect(location.updateStatus).not.toHaveBeenCalled();
  });
  it('按当前菜单查手册再读详情', async () => {
    const { root } = await mount(WarehouseList);
    await click(root, '操作手册');
    expect(manual.queryListByRelation).toHaveBeenCalledWith('592');
    expect(manual.queryUserDetail).toHaveBeenCalledWith('12');
  });
  it.each(['basic:warehouse:query', 'basic:warehouse:manual', 'support:helpDoc:query'])('缺少 %s 时不展示手册', async (key) => {
    state.denied.add(key);
    const { root } = await mount(WarehouseList);
    expect(content(root)).not.toContain('操作手册');
    expect(manual.queryListByRelation).not.toHaveBeenCalled();
  });
});
describe('库位详情动态字段', () => {
  function layout(version = 6, editable = true) {
    const fields = [{ field: { code: 'site', kind: 'TEXT', name: '库区', active: true }, create: true, edit: true, options: [] }];
    const rows = [{ id: '20', version, editable, extensions: { site: ['北区'] } }];
    state.pageFields.mockImplementation(async (url: string) => ({ data: url.endsWith('/extensions') ? { revision: 3, fields } : { rows } }));
  }
  it('仅更改动态字段走版本校验接口，混合编辑和新增随原业务一起保存', async () => {
    layout();
    const { root, instance, panel } = await mount(LocationForm);
    const site = () => elements(root, 'extra-text')[0].props;
    await instance.value.showModal('20', '2');
    await settle();
    expect(site().value).toBe('北区');
    site()['onUpdate:value']('南区');
    await settle();
    expect(panel().dirty).toBe(true);
    await click(root, '保存');
    expect(state.saveFields).toHaveBeenCalledWith('/admin/pageFields/basicLocation/values', {
      id: '20',
      version: 6,
      revision: 3,
      values: { site: ['南区'] },
    });
    expect(location.update).not.toHaveBeenCalled();

    await instance.value.showModal('20', '2');
    await settle();
    panel().draft.name = '南库';
    site()['onUpdate:value']('南区');
    await click(root, '保存');
    expect(location.update).toHaveBeenCalledWith({ id: '20', version: 6, name: '南库', extensions: { site: ['南区'] } });

    await instance.value.showModal(undefined, '2');
    await settle();
    expect(site().value).toBeUndefined();
    panel().draft.name = '新库';
    site()['onUpdate:value']('东区');
    location.create.mockResolvedValueOnce({ data: '22' });
    await click(root, '保存');
    expect(location.create).toHaveBeenCalledWith(expect.objectContaining({ name: '新库', extensions: { site: ['东区'] } }));
    expect(state.saveFields).toHaveBeenCalledOnce();
  });
  it('无动态写权限禁止编辑，主表和扩展信息版本不一致时阻止保存', async () => {
    layout(6, false);
    const { root, instance } = await mount(LocationForm);
    await instance.value.showModal('20', '2');
    await settle();
    expect(elements(root, 'extra-text')[0].props.disabled).toBe(true);
    layout(7);
    await instance.value.showModal('20', '2');
    await settle();
    expect(elements(root, 'extra-text')).toHaveLength(0);
    expect(elements(root, 'button').find((item) => content(item) === '保存')?.props.disabled).toBe(true);
  });
});
describe('表单写入', () => {
  it('普通新增库位后显示自动码，第二次保存更新原库位，不再新增', async () => {
    const onReloadList = vi.fn();
    const { root, instance, panel } = await mount(LocationForm, { onReloadList });
    const stored = { id: '21', version: 7, warehouseId: '2', name: '东侧', code: 'KW021' };
    location.create.mockResolvedValueOnce({ data: stored.id });
    location.queryDetail.mockResolvedValueOnce({ data: stored }).mockResolvedValueOnce({ data: { ...stored, name: '北侧', version: 15 } });
    await instance.value.showModal(undefined, '2');
    await settle();
    panel().draft.name = '东侧';
    await click(root, '保存');
    expect(instance.value.open).toBe(true);
    expect(panel().draft).toMatchObject({ name: '东侧', code: 'KW021' });
    expect(content(root)).not.toContain('保存并继续');
    expect(onReloadList).toHaveBeenCalledWith('21');
    panel().draft.name = '北侧';
    await click(root, '保存');
    expect(location.create).toHaveBeenCalledOnce();
    expect(location.update).toHaveBeenCalledWith({ id: '21', version: 7, name: '北侧' });
    expect(location.queryDetail).toHaveBeenCalledTimes(2);
    expect(instance.value.open).toBe(true);
    await click(root, '保存');
    expect(location.update).toHaveBeenCalledOnce();
  });
  it.each(['没有编号', '回读失败', '跨仓库'])('新建库位成功但%s时显示结果，不能重复写入', async (cause) => {
    const { instance, root, panel } = await mount(LocationForm);
    location.create.mockResolvedValueOnce({ data: cause === '没有编号' ? null : '21' });
    if (cause === '回读失败') location.queryDetail.mockRejectedValueOnce(new Error('读取失败'));
    if (cause === '跨仓库') location.queryDetail.mockResolvedValueOnce({ data: { id: '21', warehouseId: '3', version: 1 } });
    await instance.value.showModal(undefined, '2');
    await settle();
    panel().draft.name = '新库位';
    await click(root, '保存');
    expect(instance.value.open).toBe(true);
    expect(panel().draft).toEqual({});
    expect(content(root)).not.toContain('保存');
    expect(elements(root, 'alert')[0].props.message).toContain('保存成功');
    expect(location.create).toHaveBeenCalledOnce();
    if (cause === '没有编号') expect(location.queryDetail).not.toHaveBeenCalled();
  });
  it('库位已经写入，回读途中撤权即清空旧草稿并丢弃迟到详情', async () => {
    const { root, instance, panel } = await mount(LocationForm);
    await instance.value.showModal(undefined, '2');
    await settle();
    panel().draft.name = '临时库位';
    location.create.mockResolvedValueOnce({ data: '24' });
    const detail = pending<{ data: { id: string; version: number; name: string } }>();
    location.queryDetail.mockReturnValueOnce(detail.promise);
    const saving = click(root, '保存');
    await settle();
    expect(location.queryDetail).toHaveBeenCalledWith('24');
    state.denied.add('basic:location:query');
    state.revision!.value++;
    await settle();
    expect(panel().draft).toEqual({});
    detail.resolve({ data: { id: '24', version: 1, name: '撤权前的值' } });
    await saving;
    expect(instance.value.open).toBe(true);
    expect(panel().draft).toEqual({});
    expect(elements(root, 'alert')[0].props.message).toContain('保存成功');
    expect(location.create).toHaveBeenCalledOnce();
  });
  it('只有仓库新增权时保留新记录的可见字段，保存转为只读', async () => {
    state.denied.add('basic:warehouse:update');
    const { instance, root, panel } = await mount(WarehouseForm, { parents: stores });
    warehouse.create.mockResolvedValueOnce({ data: '3' });
    await instance.value.showModal(undefined, '1');
    await settle();
    panel().draft.name = '二仓';
    await click(root, '保存');
    expect(instance.value.open).toBe(true);
    expect(panel().draft.name).toBe('二仓');
    expect(content(root)).not.toContain('保存');
    expect(warehouse.update).not.toHaveBeenCalled();
  });
  it('缺少必填修改权时一次列完，不加载任何候选', async () => {
    state.denied.add('basicLocation.name.edit').add('basicLocation.warehouseId.edit');
    const { instance } = await mount(LocationForm);
    await instance.value.showModal(undefined, '2');
    expect(state.warn).toHaveBeenCalledWith('缺少修改权限：名称、所属仓库');
    expect(state.accessory).not.toHaveBeenCalled();
    expect(instance.value.open).toBe(false);
  });
  it('换调入仓库清除原库位，有修改权时可一并更改自动编码', async () => {
    warehouse.queryDetail.mockResolvedValueOnce({
      data: { id: '3', version: 3, warehouseInId: '2', locationInId: '20', code: '023', autoCode: true },
    });
    const { instance, root, panel } = await mount(WarehouseForm, { parents: stores });
    await instance.value.showModal('3');
    await settle();
    const input = elements(root, 'form-item').find((item) => item.props.name === 'warehouseInId')!;
    elements(input, 'select')[0].props.onChange('3');
    await settle();
    expect(panel().draft.locationInId).toBeUndefined();
    expect(location.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ warehouseId: '3', enabled: true }));
    panel().draft.code = '123';
    await click(root, '保存');
    expect(warehouse.update).toHaveBeenCalledWith({ id: '3', version: 3, code: '123', warehouseInId: '3', locationInId: null });
  });
  it('仅能查看编码时，其他资料变更不提交编码或来源', async () => {
    state.denied.add('basicWarehouse.code.edit');
    warehouse.queryDetail.mockResolvedValueOnce({ data: { id: '3', version: 3, code: '023', autoCode: true, name: '总仓' } });
    const { instance, root, panel } = await mount(WarehouseForm, { parents: stores });
    await instance.value.showModal('3');
    await settle();
    panel().draft.code = '123';
    panel().draft.name = '南仓';
    await click(root, '保存');
    expect(warehouse.update).toHaveBeenCalledWith({ id: '3', version: 3, name: '南仓' });
  });
  it.each(['basic:location:update', 'basicLocation.code.edit', ''])('库位自动码的编辑取决于操作和字段权，未授予项 %s', async (denied) => {
    if (denied) state.denied.add(denied);
    location.queryDetail.mockResolvedValueOnce({ data: { id: '20', version: 6, code: 'A023', autoCode: true, name: '东侧' } });
    const { instance, root, panel } = await mount(LocationForm);
    await instance.value.showModal('20', '2');
    await settle();
    const item = elements(root, 'form-item').find((entry) => entry.props.name === 'code')!;
    expect(elements(item, 'input')[0].props.disabled).toBe(!!denied);
    if (denied) return;
    panel().draft.code = ' 002a ';
    await click(root, '保存');
    expect(location.update).toHaveBeenCalledWith({ id: '20', version: 6, code: '002a' });
  });
  it('校验前加锁，继续新增沿用仓库，保留零且不加载越权辅料', async () => {
    state.denied.add('material:accessory:query');
    const { instance, root, panel } = await mount(LocationForm);
    await instance.value.showModal(undefined, '2');
    await settle();
    expect(state.accessory).not.toHaveBeenCalled();
    Object.assign(panel().draft, { name: '第一位', layerNo: 0 });
    const validation = pending<void>();
    state.validate.mockReturnValueOnce(validation.promise);
    location.create.mockResolvedValueOnce({ data: '21' });
    const button = elements(root, 'button').find((item) => content(item) === '保存并继续')!;
    const saving = button.props.onClick();
    button.props.onClick();
    expect(state.validate).toHaveBeenCalledOnce();
    validation.resolve();
    await saving;
    await settle();
    expect(location.create).toHaveBeenCalledOnce();
    expect(location.create.mock.calls[0][0]).toMatchObject({ warehouseId: '2', name: '第一位', layerNo: 0 });
    expect(location.create.mock.calls[0][0]).not.toHaveProperty('accessoryIds');
    expect(panel().draft.warehouseId).toBe('2');
    expect(panel().draft.name).toBeUndefined();
  });
  it('已停用的历史辅料可单独移除，移除后不再出现在新增选项中', async () => {
    const { instance, root } = await mount(LocationForm);
    location.queryDetail.mockResolvedValueOnce({
      data: {
        id: '22',
        version: 1,
        accessoryIds: ['6', '7'],
        accessories: [
          { id: '6', name: '拉链' },
          { id: '7', name: '拉头' },
        ],
      },
    });
    await instance.value.showModal('22', '2');
    await settle();
    const selector = () => elements(root, 'select')[0].props;
    expect(selector().options).toEqual([
      { value: '6', label: '拉链（已停用）' },
      { value: '7', label: '拉头（已停用）' },
    ]);
    selector()['onUpdate:value'](['7']);
    await settle();
    expect(selector().options).toEqual([{ value: '7', label: '拉头（已停用）' }]);
    await click(root, '保存');
    expect(location.update).toHaveBeenCalledWith({ id: '22', version: 1, accessoryIds: ['7'] });
  });
  it('超时保留草稿并阻止重复尝试，清空关联使用空数组', async () => {
    const { instance, root, panel } = await mount(LocationForm);
    location.queryDetail.mockResolvedValueOnce({ data: { id: '22', version: 1, customerIds: ['8'], accessoryIds: ['6', '7'] } });
    await instance.value.showModal('22', '2');
    await settle();
    Object.assign(panel().draft, { customerIds: [], accessoryIds: ['7', '6'] });
    location.update.mockRejectedValueOnce(new Error('超时'));
    await click(root, '保存');
    expect(location.update).toHaveBeenCalledWith({ id: '22', version: 1, customerIds: [] });
    expect(panel().draft.customerIds).toEqual([]);
    expect(elements(root, 'button').find((item) => content(item) === '保存')?.props.disabled).toBe(true);
    expect(instance.value.saving).toBe(false);
  });
});
describe('表头和导入', () => {
  it('仓库与库位使用统一查排表头，仍可双击还原列宽', async () => {
    const resize = vi.fn();
    expect([...warehouseColumns, ...locationColumns].every((col) => col.headerQuery)).toBe(true);
    const { root } = await mount(RecordHeader, { field: 'name', title: '名称', onResize: resize });
    expect(elements(root, 'button')).toHaveLength(2);
    const grip = all(root).find((item) => item.props.role === 'separator')!;
    grip.props.onDblclick({ stopPropagation: vi.fn() });
    expect(resize).toHaveBeenCalledWith(undefined);
  });
  it('仓库查排保留导航上级，阻止调序和移动，重置恢复原操作', async () => {
    const { root, table } = await mount(WarehouseList);
    const headers = { headerFilters: [{ field: 'identity', value: '仓' }], headerSort: { field: 'identity', asc: false } };
    warehouse.queryTree.mockResolvedValueOnce({ data: [{ ...stores[0], matched: false }, stores[2], stores[1]] });
    Object.assign(table().query, headers);
    table().onQueryChange();
    await settle();
    expect(warehouse.queryTree).toHaveBeenLastCalledWith(expect.objectContaining(headers));
    expect(table()['data-source'][0].children.map((item: { id: string }) => item.id)).toEqual(['3', '2']);
    const disabled = (title: string) => elements(root, 'button').find((item) => content(item) === title)?.props.disabled;
    for (const title of ['移动', '上移', '下移']) expect(disabled(title)).toBe(true);
    await click(root, '重置');
    expect(table().query.headerSort).toBeUndefined();
    expect(table().query.headerFilters).toBeUndefined();
    expect(disabled('下移')).toBe(false);
  });
  it('库位查排回第一页并始终限定当前业务仓，无客户来源时不恢复客户列', async () => {
    state.denied.add('customer:archive:query');
    const { table, root } = await mount(WarehouseList);
    const headers = { headerFilters: [{ field: 'enabled', value: '启用' }], headerSort: { field: 'capacityQty', asc: true } };
    Object.assign(table(1).query, headers, { pageNum: 4 });
    table(1).onQueryChange();
    await settle();
    expect(location.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ ...headers, pageNum: 1, warehouseId: '2' }));
    expect(table(1).columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'customers' }));
    table(1).rowSelection.onChange(['20']);
    await settle();
    expect(elements(root, 'button').filter((item) => content(item) === '移动')[1]?.props.disabled).toBe(true);
  });
  it('两套导入列仅修正失败格，按原行号整批重传', () => {
    for (const columns of [warehouseImportColumns, locationImportColumns]) {
      const data = Object.fromEntries(columns.map((col) => [col.field, '']));
      const rows = [
        { rowNumber: 2, data, valid: true, invalidFields: [], validationFailureReasons: [] },
        { rowNumber: 3, data, valid: false, invalidFields: ['name'], validationFailureReasons: ['名称必填'] },
      ];
      const fixed = updateImportCell(rows, 3, 'name', '新名称');
      expect(buildImportRows(fixed)).toEqual([
        { rowNumber: 2, data },
        { rowNumber: 3, data: { ...data, name: '新名称' } },
      ]);
    }
  });
});
