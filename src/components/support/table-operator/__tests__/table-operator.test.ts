vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { Modal } from 'ant-design-vue';
import Sortable from 'sortablejs';
import TableOperator from '../index.vue';
import TableColumnModal from '../table-column-modal.vue';
import { tableColumnApi } from '/@/api/support/table-column-api';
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

  it('未设置 tableId 时沿用配置提示，无需权限且不调用持久化接口', async () => {
    const view = await mount([], null);
    expect(view.hasTool('列设置')).toBe(true);
    await view.open();
    expect(all(view.root).some((item) => item.type === 'record-panel')).toBe(true);
    expect(view.hasButton('保存')).toBe(false);
    expect(view.hasButton('恢复默认')).toBe(false);
    expect(tableColumnApi.queryColumns).not.toHaveBeenCalled();
    expect(tableColumnApi.update).not.toHaveBeenCalled();
    expect(tableColumnApi.delete).not.toHaveBeenCalled();
  });
});
