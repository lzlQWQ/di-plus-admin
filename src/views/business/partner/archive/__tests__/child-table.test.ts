import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref, ssrContextKey } from 'vue';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import { useRecordList } from '/@/components/framework/record-list';
import RecordTable from '/@/components/framework/record-list/record-table.vue';
import { advanceSession } from '/@/lib/session-response';
import { checkSavedRows, useChildTable } from '../child-table';

it('独立保存后按档案和真实主键核对整表，拒收跨档、缺行、重复主键和旧版本', () => {
  const before = [{ id: '21', version: 4 }, {}];
  const row = { id: '21', version: 6, supplierId: '900' };
  const created = { id: '22', version: 0, supplierId: '900' };
  expect(() => checkSavedRows(before, [created, row], '900')).not.toThrow();
  expect(() => checkSavedRows(before, [row], '900')).toThrow();
  expect(() => checkSavedRows(before, [row, row], '900')).toThrow();
  expect(() => checkSavedRows(before, [created, row], '901')).toThrow();
  expect(() => checkSavedRows(before, [created, { ...row, version: 3 }], '900')).toThrow();
});

const mocks = vi.hoisted(() => ({ confirm: vi.fn(), destroy: vi.fn(), warning: vi.fn(), success: vi.fn() }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { warning: mocks.warning, success: mocks.success },
  Modal: { confirm: mocks.confirm },
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));

interface Row {
  key: string;
  id?: string;
  version?: number;
  name: string;
  changed?: boolean;
}
let unmount: (() => void) | undefined;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.confirm.mockReturnValue({ destroy: mocks.destroy });
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

function mount() {
  const root = node('root');
  const owner = reactive({ archiveId: '101', archiveVersion: 4, extensionVersion: 8 });
  const rows = ref<Row[]>([
    { key: '21', id: '21', version: 2, name: '棉布' },
    { key: '22', id: '22', version: 1, name: '纽扣' },
  ]);
  const permissions = { query: true, remove: true };
  const deleting = ref(false);
  const remove = vi.fn().mockResolvedValue(undefined);
  const refresh = vi.fn().mockResolvedValue(undefined);
  const changed = vi.fn();
  const list = useRecordList(() => rows.value, { key: row => row.key });
  const create = () => useChildTable(owner, rows, list, {
    name: '附件',
    key: row => row.key,
    draft: row => !row.id,
    dirty: () => rows.value.filter(row => !row.id || row.changed),
    locked: () => deleting.value,
    failed: () => false,
    canQuery: () => permissions.query,
    canDelete: () => permissions.remove,
    deleting,
    remove,
    refresh,
    changed,
  });
  let table!: ReturnType<typeof create>;
  const app = renderer.createApp({
    setup() {
      table = create();
      return () => h(RecordTable, {
        ref: table.childTable,
        ...list.table,
        columns: [{ title: '名称', dataIndex: 'name' }],
        dataSource: rows.value,
      });
    },
  });
  app.provide(ssrContextKey, { modules: new Set() });
  app.component('a-button', container('button'));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () =>
      h('table', attrs, (attrs.columns as object[]).flatMap(column => slots.headerCell?.({ column }) ?? [])),
  }));
  app.mount(root);
  const scroll = vi.spyOn(table.childTable.value!, 'focusRow');
  unmount = () => app.unmount();
  const header = () => all(root).find(n => n.type === 'header')!.props;
  const shown = () => (all(root).find(n => n.type === 'table')!.props.dataSource as Row[]).map(row => row.key);
  const dialog = () => mocks.confirm.mock.calls.at(-1)![0];
  const select = (...keys: string[]) => list.table.rowSelection.onChange(keys);
  return { owner, rows, permissions, remove, refresh, changed, scroll, list, table, header, shown, dialog, select };
}

describe('供方档案子表的新增定位与未保存修改', () => {
  it('真实表头筛选和降序后连续新增，恢复原序，只定位并滚动到最后一条，删除不沿用旧目标', async () => {
    const { table, list, header, shown, select, scroll } = mount();
    header().onFilter('纽扣');
    header().onSort();
    header().onSort();
    await settle();
    expect(shown()).toEqual(['22']);
    select('22');
    list.locate('22');
    table.append({ key: 'new-1', name: '' });
    table.append({ key: 'new-2', name: '' });
    await settle();
    expect(shown()).toEqual(['21', '22', 'new-1', 'new-2']);
    expect(header().ascending).toBeNull();
    expect(header().filter).toBeUndefined();
    expect(list.current?.key).toBe('new-2');
    expect(list.selected).toEqual([]);
    expect(table.targets.value).toEqual([]);
    expect(scroll).toHaveBeenCalledExactlyOnceWith('new-2', undefined, false);
  });

  it('新增无权或列已隐藏时保留表头查排、行和勾选', async () => {
    const { table, header, shown, select, rows, permissions, scroll } = mount();
    header().onFilter('纽扣');
    await settle();
    select('22');
    permissions.query = false;
    table.append({ key: 'new-1', name: '' });
    permissions.query = true;
    const reset = vi.fn();
    table.childTable.value = { reset, allColumnsHidden: true, focusRow: vi.fn() };
    table.append({ key: 'new-2', name: '' });
    await settle();
    expect(reset).not.toHaveBeenCalled();
    expect(scroll).not.toHaveBeenCalled();
    expect(rows.value).toHaveLength(2);
    expect(shown()).toEqual(['22']);
    expect(table.targets.value.map(row => row.key)).toEqual(['22']);
  });

  it('选中已有行删除不能丢弃被表头筛掉的其他修改，未保存草稿可以单独移除', async () => {
    const { table, rows, header, select, remove, refresh } = mount();
    rows.value[0].changed = true;
    header().onFilter('纽扣');
    await settle();
    select('22');
    await table.handleDelete();
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('先保存或放弃'));
    table.append({ key: 'new-1', name: '' });
    await settle();
    select('new-1');
    await table.handleDelete();
    await settle();
    expect(rows.value).toHaveLength(2);
    expect(rows.value[0].changed).toBe(true);
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('删除持久化行和勾选的草稿仅提交物理行及打开时的双版本，清空后再添无旧勾选', async () => {
    const { table, rows, select, remove, refresh, changed, dialog, list } = mount();
    table.append({ key: 'new-1', name: '' });
    await settle();
    select('21', '22', 'new-1');
    const deleting = table.handleDelete();
    dialog().onOk();
    dialog().onOk();
    await deleting;
    await settle();
    expect(remove).toHaveBeenCalledExactlyOnceWith({
      archiveId: '101', version: 4, extensionVersion: 8, rows: [{ id: '21', version: 2 }, { id: '22', version: 1 }],
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(rows.value).toEqual([]);
    expect(list.current).toBeUndefined();
    expect(table.targets.value).toEqual([]);
    table.append({ key: 'new-2', name: '' });
    await settle();
    expect(list.current?.key).toBe('new-2');
    expect(table.targets.value).toEqual([]);
  });

  it.each(['取消', '切用户', '换档', '主版本', '扩展版本', '行版本', '选中行', '其他行变脏', '撤销删除权', '撤销查看权', '卸载'])(
    '打开删除确认后发生%s，不提交旧目标也不刷新',
    async (event) => {
      const { owner, table, rows, permissions, select, remove, refresh, dialog } = mount();
      select('22');
      const deleting = table.handleDelete();
      const confirm = dialog();
      if (event === '取消') confirm.onCancel();
      if (event === '切用户') advanceSession();
      if (event === '换档') owner.archiveId = '102';
      if (event === '主版本') owner.archiveVersion++;
      if (event === '扩展版本') owner.extensionVersion++;
      if (event === '行版本') rows.value[1].version = 9;
      if (event === '选中行') select('21');
      if (event === '其他行变脏') rows.value[0].changed = true;
      if (event === '撤销删除权') permissions.remove = false;
      if (event === '撤销查看权') permissions.query = false;
      if (event === '卸载') {
        unmount?.();
        unmount = undefined;
        expect(mocks.destroy).toHaveBeenCalledTimes(1);
      }
      confirm.onOk();
      await deleting;
      expect(remove).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
      expect(rows.value).toHaveLength(2);
    }
  );

  it('取消勾选后仍高亮同一行，先前的删除确认不能回退到当前行继续提交', async () => {
    const { list, table, select, dialog, remove, refresh } = mount();
    list.locate('22');
    select('22');
    const deleting = table.handleDelete();
    select();
    expect(table.targets.value[0].key).toBe('22');
    dialog().onOk();
    await deleting;
    expect(remove).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('手动刷新有改动需确认，取消和切用户均保留输入', async () => {
    const { rows, table, dialog, refresh } = mount();
    rows.value[0].changed = true;
    const first = table.requestRefresh();
    dialog().onCancel();
    await first;
    expect(refresh).not.toHaveBeenCalled();
    const second = table.requestRefresh();
    advanceSession();
    dialog().onOk();
    await second;
    expect(refresh).not.toHaveBeenCalled();
    expect(rows.value[0].changed).toBe(true);
    const last = table.requestRefresh();
    dialog().onOk();
    await last;
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
