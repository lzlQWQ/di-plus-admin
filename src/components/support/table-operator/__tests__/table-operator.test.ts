vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { Modal } from 'ant-design-vue';
import Sortable from 'sortablejs';
import TableOperator from '../index.vue';
import TableColumnModal from '../table-column-modal.vue';
import { tableColumnApi } from '/@/api/support/table-column-api';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { permittedColumns } from '/@/components/business/design/company-order';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';

vi.mock('/@/api/support/table-column-api', () => ({ tableColumnApi: { queryColumns: vi.fn(), update: vi.fn(), delete: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ theme:{useToken:()=>({token:{value:{}}})},message: { success: vi.fn(), error: vi.fn() }, Modal: { confirm: vi.fn() } }));
vi.mock('sortablejs', () => ({ default: { create: vi.fn() } }));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/app-config', () => ({ useAppConfigStore: () => ({ startFullScreen: vi.fn(), exitFullScreen: vi.fn() }) }));

const columns = (): import('../table-column-merge').TableColumn[] => [
  { title: '名称', dataIndex: 'name', width: 200 },
  { title: '状态', dataIndex: 'status', width: 100 },
];
const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.stubGlobal('document', { querySelector: vi.fn().mockReturnValue({}) });
  vi.mocked(tableColumnApi.queryColumns).mockResolvedValue({ data: '' } as any);
  vi.mocked(tableColumnApi.update).mockResolvedValue({ data: true } as any);
  vi.mocked(tableColumnApi.delete).mockResolvedValue({ data: true } as any);
});
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.unstubAllGlobals();
});

async function mount(actions: string[], tableId: number | null = 10, standalone = false, initialColumns = columns()) {
  const permissions = reactive(new Set(actions.map((action) => `support:tableColumn:${action}`)));
  const changes = vi.fn();
  const refresh = vi.fn();
  const root = node('root');
  const props = reactive({ tableId, modelValue: initialColumns, refresh, 'onUpdate:modelValue': changes, onChange: changes });
  const app = renderer.createApp(standalone ? TableColumnModal : { render: () => h(TableOperator, props) });
  app.config.globalProperties.$privilege = (permission: string) => permissions.has(permission);
  for (const name of ['a-tooltip', 'a-button', 'a-alert', 'a-input-number']) app.component(name, container(name));
  for (const name of [
    'fullscreen-outlined',
    'fullscreen-exit-outlined',
    'redo-outlined',
    'setting-outlined',
    'smile-outlined',
    'pushpin-outlined',
    'drag-outlined',
  ]) {
    app.component(name, { render: () => null });
  }
  app.component('a-space',container('a-space'));
  app.component(
    'a-table',
    defineComponent({
      props: ['dataSource', 'rowSelection'],
      setup: (props) => () => h('table', { ...props }),
    })
  );
  const instance = app.mount(root) as unknown as { show: (items: ReturnType<typeof columns>, tableId: number | null) => void };
  cleanups.push(() => app.unmount());
  await settle();
  return {
    root,
    instance,
    props,
    permissions,
    changes,
    refresh,
    hasButton: (label: string) => all(root).some((item) => item.props.onClick && content(item).trim() === label),
    hasTool: (title: string) => all(root).some((item) => item.props.title === title),
    async open() {
      if (standalone) instance.show(initialColumns, tableId);
      else
        all(root)
          .find((item) => item.props.title === '列设置')!
          .children.find((item) => item.props.onClick)!
          .props.onClick();
      await settle();
    },
  };
}

describe('表格列设置权限', () => {
  it('前次查询迟到不能覆盖本次列，旧确认和重复点击不得跨表写回', async () => {
    const view = await mount(['query', 'update', 'delete'], 10, true);
    let finish!: (data: any) => void;
    vi.mocked(tableColumnApi.queryColumns).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    await view.open();
    view.instance.show([{ ...columns()[0], dataIndex: 'other' }], 20);
    await settle();
    await click(view.root, '恢复默认');
    view.instance.show([{ ...columns()[0], dataIndex: 'current' }], 30);
    await settle();
    finish({ data: '' });
    await settle();
    const table = all(view.root).find((item) => item.type === 'table')!;
    expect(table.props.dataSource.map((item: { columnKey: string }) => item.columnKey)).toEqual(['current']);
    table.props.rowSelection.onChange(['other']);
    await settle();
    expect(table.props.rowSelection.selectedRowKeys).toEqual([]);
    vi.mocked(Modal.confirm).mock.lastCall![0].onOk!();
    expect(tableColumnApi.delete).not.toHaveBeenCalled();
    const save = all(view.root).find((item) => content(item).trim() === '保存' && item.props.onClick)!.props.onClick;
    await Promise.all([save(), save()]);
    expect(tableColumnApi.update).toHaveBeenCalledOnce();
    expect(tableColumnApi.update).toHaveBeenCalledWith(expect.objectContaining({ tableId: 30 }));
  });

  it('列设置读取失败时禁用写回，避免默认列覆盖个人设置', async () => {
    const view = await mount(['query', 'update'], 10, true);
    vi.mocked(tableColumnApi.queryColumns).mockRejectedValueOnce(new Error('读取失败'));
    await view.open();
    expect(view.hasButton('保存')).toBe(false);
    expect(tableColumnApi.update).not.toHaveBeenCalled();
  });
  it('拖动仅按数据行排序，忽略测量行，不能穿过固定列', async () => {
    const lines = ['number', 'name', 'status', 'fixed', 'date'].map((key) => ({
      title: key, dataIndex: key, fixed: key === 'fixed',
    }));
    const children = lines.map(({ dataIndex }) => ({ dataset: { rowKey: dataIndex } }));
    const tbody = { querySelectorAll: vi.fn(() => children), insertBefore: vi.fn() };
    vi.mocked(document.querySelector).mockReturnValue(tbody as any);
    const view = await mount(['query', 'update'], 10, true, lines);
    await view.open();
    const settings = vi.mocked(Sortable.create).mock.lastCall![1]!;
    expect(settings.draggable).toBe('tr[data-row-key]');
    const drag = (from: number, to: number) => settings.onEnd!({
      oldIndex: from + 1, newIndex: to + 1, oldDraggableIndex: from, newDraggableIndex: to, item: children[from],
    } as any);
    drag(0, 2);
    await settle();
    expect(tbody.insertBefore).toHaveBeenCalledWith(children[0], children[1]);
    drag(4, 0);
    drag(3, 2);
    drag(1, 5);
    await click(view.root, '保存');
    expect(vi.mocked(tableColumnApi.update).mock.lastCall![0].columnList).toEqual(
      ['name', 'status', 'number', 'fixed', 'date'].map((columnKey) => expect.objectContaining({ columnKey }))
    );
  });

  it.each([
    [TABLE_ID_CONST.BUSINESS.COOPERATION_PROCESSING_PICK, 'warehouseId', 'stockId'],
    [TABLE_ID_CONST.BUSINESS.MPS_COST_LINES, 'name', 'amount'],
    [TABLE_ID_CONST.BUSINESS.ORDER_ADJUSTMENT_LINES, 'po', 'quantity'],
    [TABLE_ID_CONST.BUSINESS.ORDER_ADJUSTMENT_LOG, 'time', 'oldPo'],
    [TABLE_ID_CONST.BUSINESS.SUPPLY_FABRIC_DELIVERY_BATCH, 'remark', 'batch'],
    [TABLE_ID_CONST.BUSINESS.SUPPLY_ACCESSORY_DELIVERY_BATCH, 'remark', 'batch'],
    [TABLE_ID_CONST.BUSINESS.PRODUCT_MATERIAL_PREVIEW, 'name', 'gross'],
    [TABLE_ID_CONST.ARCHIVE_USAGE.salesOrder, 'code', 'quantity'],
    [TABLE_ID_CONST.BUSINESS.SKU_CUSTOMER_PRICE_PICKER, 'itemCode', 'barcode'],
    [TABLE_ID_CONST.BUSINESS.SKU_TIER_PRICE_PICKER, 'colorName', 'sizeName'],
    [TABLE_ID_CONST.SYSTEM.USER_GROUP_MEMBER, 'nickName', 'actualName'],
    [TABLE_ID_CONST.SYSTEM.ROLE_USER, 'realName', 'departmentName'],
    [TABLE_ID_CONST.SUPPORT.DICT_DATA, 'dataLabel', 'dataValue'],
    [TABLE_ID_CONST.SUPPORT.CODE_GENERATOR, 'tableName', 'configTime'],
    [TABLE_ID_CONST.SUPPORT.LOGIN_FAIL, 'username', 'lockFlag'],
    [TABLE_ID_CONST.SUPPORT.FILE, 'fileName', 'fileType'],
    [TABLE_ID_CONST.SUPPORT.CHANGE_LOG, 'updateVersion', 'publishAuthor'],
  ] as const)('表格 %s 按编号保存并回读用户列宽和隐藏列', async (tableId, first, second) => {
    const initial = [first, second].map((dataIndex) => ({ title: dataIndex, dataIndex, width: 120 }));
    const view = await mount(['query', 'update'], tableId, false, initial);
    await view.open();
    expect(view.hasButton('保存')).toBe(true);
    const table = all(view.root).find((item) => item.type === 'table')!;
    table.props.dataSource[0].width = 230;
    table.props.rowSelection.onChange([first]);
    await click(view.root, '保存');
    const saved = vi.mocked(tableColumnApi.update).mock.lastCall![0];
    expect(saved.tableId).toBe(tableId);
    vi.mocked(tableColumnApi.queryColumns).mockResolvedValueOnce({ data: JSON.stringify(saved.columnList) } as any);
    const reopened = await mount(['query'], tableId, false, initial);
    expect(tableColumnApi.queryColumns).toHaveBeenLastCalledWith(tableId);
    expect(reopened.changes).toHaveBeenLastCalledWith([expect.objectContaining({ dataIndex: first, width: 230 })]);
  });

  it('切表后的旧查询不得覆盖当前表偏好，查询期间撤权列不得回流', async () => {
    let finish!: (data: any) => void;
    vi.mocked(tableColumnApi.queryColumns).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const view = await mount(['query']);
    view.props.tableId = 11;
    view.props.modelValue = [columns()[0]];
    await settle();
    expect(view.changes).toHaveBeenCalledOnce();
    expect(view.changes).toHaveBeenLastCalledWith([expect.objectContaining({ dataIndex: 'name' })]);
    finish({ data: '[{"columnKey":"name","showFlag":false,"sort":1}]' });
    await settle();
    expect(view.changes).toHaveBeenCalledOnce();
    await view.open();
    const table = all(view.root).find(item => item.type === 'table')!;
    expect(table.props.dataSource.map((row: { columnKey: string }) => row.columnKey)).toEqual(['name']);
  });

  it('同表权限变更后读取最新列和新增列，个人隐藏列仍可重新选择', async () => {
    let finish!: (data: any) => void;
    vi.mocked(tableColumnApi.queryColumns).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const view = await mount(['query']);
    view.props.modelValue = [columns()[1], { dataIndex: 'added', title: '新增' }];
    await settle();
    finish({ data: '[{"columnKey":"status","showFlag":false,"sort":1}]' });
    await settle();
    expect(view.changes).toHaveBeenLastCalledWith([expect.objectContaining({ dataIndex: 'added' })]);
    view.props.modelValue = view.changes.mock.lastCall![0];
    await settle();
    await view.open();
    const table = all(view.root).find(item => item.type === 'table')!;
    expect(table.props.dataSource.map((row: { columnKey: string }) => row.columnKey)).toEqual(['status', 'added']);
  });

  it('持久化列配置未授权时隐藏设置入口，保留全屏和刷新，不发查询', async () => {
    const view = await mount([]);
    expect(view.hasTool('列设置')).toBe(false);
    expect(view.hasTool('全屏')).toBe(true);
    expect(view.hasTool('刷新')).toBe(true);
    all(view.root)
      .find((item) => item.props.title === '刷新')!
      .children.find((item) => item.props.onClick)!
      .props.onClick();
    expect(view.refresh).toHaveBeenCalledOnce();
    view.props.tableId = 20;
    await settle();
    expect(tableColumnApi.queryColumns).not.toHaveBeenCalled();
  });

  it('查询权限只读取配置，隐藏保存与恢复默认，列宽变化也不自动写入', async () => {
    vi.mocked(tableColumnApi.queryColumns).mockResolvedValue({
      data: JSON.stringify([{ columnKey: 'name', sort: 1, width: 150, showFlag: true }]),
    } as any);
    const view = await mount(['query'], 10, false, [{ ...columns()[0], dragAndDropFlag: true }, columns()[1]]);
    expect(tableColumnApi.queryColumns).toHaveBeenCalledWith(10);
    await view.open();
    expect(view.hasButton('保存')).toBe(false);
    expect(view.hasButton('恢复默认')).toBe(false);
    expect(tableColumnApi.update).not.toHaveBeenCalled();
    expect(tableColumnApi.delete).not.toHaveBeenCalled();
    expect(Sortable.create).toHaveBeenCalledOnce();
    const modal = await mount(['query'], 10, true, [{ ...columns()[0], dragAndDropFlag: true }, columns()[1]]);
    await modal.open();
    expect(tableColumnApi.update).not.toHaveBeenCalled();
  });

  it('读取和更新均授权时沿用列宽自动保存', async () => {
    vi.mocked(tableColumnApi.queryColumns).mockResolvedValue({
      data: JSON.stringify([{ columnKey: 'name', sort: 1, width: 150, showFlag: true }]),
    } as any);
    const view = await mount(['query', 'update'], 10, true, [{ ...columns()[0], dragAndDropFlag: true }, columns()[1]]);
    await view.open();
    expect(tableColumnApi.update).toHaveBeenCalledWith(expect.objectContaining({ tableId: 10 }));
    expect(view.hasButton('保存')).toBe(true);
  });

  it('只有更新权限也能基于当前列保存，不要求查询权限', async () => {
    const view = await mount(['update']);
    await view.open();
    expect(tableColumnApi.queryColumns).not.toHaveBeenCalled();
    expect(view.hasButton('保存')).toBe(true);
    expect(view.hasButton('恢复默认')).toBe(false);
    const table = all(view.root).find((item) => item.type === 'table')!;
    table.props.dataSource[0].width = 240;
    table.props.rowSelection.onChange(['name']);
    await click(view.root, '保存');
    expect(tableColumnApi.update).toHaveBeenCalledWith({
      tableId: 10,
      columnList: [
        { columnKey: 'name', sort: 1, width: 240, showFlag: true },
        { columnKey: 'status', sort: 2, width: 100, showFlag: false },
      ],
    });
    expect(view.changes).toHaveBeenCalled();
  });

  it('仅有更新权限，隐藏全部后仍能重新勾选未撤权列，不依赖查询和删除', async () => {
    const view = await mount(['update']);
    const table = () => all(view.root).find(item => item.type === 'table')!;
    await view.open();
    table().props.rowSelection.onChange([]);
    await click(view.root, '保存');
    const empty: ReturnType<typeof columns> = view.changes.mock.lastCall![0];
    expect(empty).toEqual([]);
    view.props.modelValue = permittedColumns(empty, c => c.dataIndex !== 'status');
    await settle();
    await view.open();
    expect(table().props.dataSource.map((c: {columnKey: string}) => c.columnKey)).toEqual(['name']);
    expect(table().props.rowSelection.selectedRowKeys).toEqual([]);
    table().props.rowSelection.onChange(['name']);
    await click(view.root, '保存');
    expect(view.changes).toHaveBeenLastCalledWith([expect.objectContaining({ dataIndex: 'name' })]);
    expect(tableColumnApi.queryColumns).not.toHaveBeenCalled();
    expect(tableColumnApi.delete).not.toHaveBeenCalled();
  });

  it('只有删除权限也能恢复默认，不要求查询或更新权限', async () => {
    const view = await mount(['delete']);
    await view.open();
    expect(tableColumnApi.queryColumns).not.toHaveBeenCalled();
    expect(view.hasButton('保存')).toBe(false);
    await click(view.root, '恢复默认');
    vi.mocked(Modal.confirm).mock.lastCall![0].onOk!();
    await settle();
    expect(tableColumnApi.delete).toHaveBeenCalledWith(10);
    expect(tableColumnApi.update).not.toHaveBeenCalled();
  });

  it('取消授权后保存旧事件和恢复默认确认都不发请求', async () => {
    const view = await mount(['update', 'delete']);
    await view.open();
    const save = all(view.root).find((item) => content(item).trim() === '保存' && item.props.onClick)!.props.onClick;
    await click(view.root, '恢复默认');
    view.permissions.clear();
    await save();
    vi.mocked(Modal.confirm).mock.lastCall![0].onOk!();
    await settle();
    expect(tableColumnApi.update).not.toHaveBeenCalled();
    expect(tableColumnApi.delete).not.toHaveBeenCalled();
  });

  it('直接调用弹窗入口也检查权限', async () => {
    const view = await mount([], 10, true);
    await view.open();
    expect(all(view.root).some((item) => item.type === 'record-panel')).toBe(false);
    expect(tableColumnApi.queryColumns).not.toHaveBeenCalled();
  });

  it('无表号时只保留刷新与全屏，即使有权限也不显示开发提示', async () => {
    const view = await mount(['query', 'update', 'delete'], null);
    expect(view.hasTool('列设置')).toBe(false);
    expect(view.hasTool('刷新')).toBe(true);
    expect(view.hasTool('全屏')).toBe(true);
    const direct = await mount(['query', 'update'], null, true);
    await direct.open();
    expect(all(direct.root).some((item) => item.type === 'record-panel')).toBe(false);
    expect(tableColumnApi.queryColumns).not.toHaveBeenCalled();
    expect(tableColumnApi.update).not.toHaveBeenCalled();
    expect(tableColumnApi.delete).not.toHaveBeenCalled();
  });
});
