import { describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, shallowRef } from 'vue';
import { message } from 'ant-design-vue';
import { fittingColumns } from '../table-space';
import { useRecordList, runRecordBatch } from '../index';
import { queryLocal } from '../header-query';
import { panelWidth, resizeIntent } from '../../record-panel/width';
import { PAGE_SIZE, PAGE_SIZE_OPTIONS, applyPageSettings } from '/@/constants/common-const';

vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: { colorBgContainer: '#fff', colorTextBase: '#000', colorPrimary: '#1677ff' } } }) },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
  message: { success: vi.fn(), error: vi.fn(), loading: vi.fn() },
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));

describe('统一记录交互', () => {
  const first = { id: '2135266565061345281', name: '甲' };
  const second = { id: '2135266565061345282', name: '乙' };
  const click = { detail: 1 } as MouseEvent;
  it('保存刷新沿用仍可见主键，替换为最新行并定位已保存记录，普通刷新继续清除勾选', async () => {
    const rows = shallowRef([first, second]);
    const list = useRecordList(() => rows.value);
    list.locate(first.id);
    list.table.rowSelection.onChange([first.id, second.id]);
    const fresh = { ...second, name: '乙改' };
    const saved = { id: '2135266565061345283', name: '丙' };
    await list.refreshAfterSave(async () => {
      rows.value = [fresh, saved];
    }, saved.id);
    expect(list.selected).toEqual([fresh]);
    expect(list.selected[0]).toBe(fresh);
    expect(list.current).toBe(saved);
    rows.value = [{ ...fresh }];
    await nextTick();
    expect(list.selected).toHaveLength(0);
    expect(list.current).toBeUndefined();
  });
  it('保存后刷新时保留当前过滤，不夺回已经切换的选择', async () => {
    const rows = shallowRef([first, second]);
    const list = useRecordList(() => rows.value);
    list.locate(first.id);
    list.table.rowSelection.onChange([first.id, second.id]);
    await list.refreshAfterSave(() => {
      rows.value = [{ ...first }, { ...second }];
      list.table.recordView(Symbol(), [second]);
    }, first.id);
    expect(list.current).toBeUndefined();
    expect(list.selected.map((row) => row.id)).toEqual([second.id]);
    await list.refreshAfterSave(async () => {
      await nextTick();
      list.locate(second.id);
      list.table.rowSelection.onChange([]);
    }, first.id);
    expect(list.current?.id).toBe(second.id);
    expect(list.selected).toHaveLength(0);
  });
  it('双击后立即标记正在打开，重复点击只请求一次，失败后可重新打开', async () => {
    vi.useFakeTimers();
    const hide = vi.fn();
    vi.mocked(message.loading).mockReturnValue(hide as unknown as ReturnType<typeof message.loading>);
    try {
      let reject!: (e: Error) => void;
      const open = vi.fn().mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
      const list = useRecordList(() => [first, second], { open });
      const task = list.open(first);
      expect(list.customRow(first)['aria-busy']).toBe(true);
      expect(list.customRow(second)['aria-busy']).toBeUndefined();
      list.customRow(first).onDblclick(click);
      expect(open).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(159);
      expect(message.loading).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(message.loading).toHaveBeenCalledOnce();
      reject(new Error('失败'));
      await expect(task).rejects.toThrow('失败');
      expect(hide).toHaveBeenCalledOnce();
      expect(list.customRow(first)['aria-busy']).toBeUndefined();
      await list.open(first);
      vi.runAllTimers();
      expect(open).toHaveBeenCalledTimes(2);
      expect(message.loading).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
  it('切换记录后前一次响应不能清除新提示，销毁页面释放提示', async () => {
    vi.useFakeTimers();
    const scope = effectScope();
    const close = vi.fn();
    vi.mocked(message.loading).mockReturnValue(close as unknown as ReturnType<typeof message.loading>);
    try {
      const finish: (() => void)[] = [];
      const list = scope.run(() => useRecordList(() => [first, second], {
        open: () => new Promise<void>((done) => finish.push(done)),
      }))!;
      const a = list.open(first);
      vi.advanceTimersByTime(180);
      const b = list.open(second);
      vi.advanceTimersByTime(180);
      finish[0]();
      await a;
      expect(close).toHaveBeenCalledOnce();
      expect(list.customRow(second)['aria-busy']).toBe(true);
      scope.stop();
      expect(close).toHaveBeenCalledTimes(2);
      finish[1]();
      await b;
      expect(close).toHaveBeenCalledTimes(2);
    } finally {
      scope.stop();
      vi.useRealTimers();
    }
  });
  it('按可见序号交替，按字符串 ID 跟踪定位，换页清空勾选', async () => {
    const data = shallowRef([first, second]);
    const list = useRecordList(() => data.value);
    expect(list.customRow(first, 0).class).toContainEqual({ 'record-row-even': false });
    expect(list.customRow(second, 1).class).toContainEqual({ 'record-row-even': true });
    list.customRow(first).onClick(click);
    list.table.rowSelection.onChange([second.id]);
    expect(list.current).toBe(first);
    expect(list.single).toBe(second);
    data.value = [second, { ...first }];
    await nextTick();
    expect(list.customRow(data.value[1], 1)['aria-current']).toBe(true);
    expect(list.selected).toEqual([]);
    data.value = [second];
    await nextTick();
    expect(list.current).toBeUndefined();
  });
  it('保存刷新后读取目标行的最新对象，已移出列表的行不会误开', async () => {
    const refreshed = { ...second, name: '乙（新）' };
    const data = shallowRef([first, second]);
    const open = vi.fn();
    const list = useRecordList(() => data.value, {
      open,
      beforeLeave: () => {
        data.value = [refreshed];
        return true;
      },
    });
    await list.open(second);
    expect(open).toHaveBeenCalledWith(refreshed);
    await list.open(first);
    expect(open).toHaveBeenCalledOnce();
    expect(list.current).toBe(refreshed);
  });
  it('无主键的临时行可独立定位，拒绝切换保留明细', async () => {
    const data = [{}, {}];
    const keys = new Map(data.map((row, i) => [row, i]));
    const options = { key: (row: object) => keys.get(row)!, beforeLeave: vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false) };
    const a = useRecordList(() => data, options);
    const b = useRecordList(() => data, options);
    await a.open(data[0]);
    await a.open(data[1]);
    expect(b.current).toBeUndefined();
    expect(a.current).toBe(data[0]);
    expect(a.previewOpen).toBe(true);
  });
  it('批处理在失败处中止并刷新，释放锁', async () => {
    const busy = shallowRef(false);
    const execute = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('冲突'));
    const refresh = vi.fn();
    await runRecordBatch({ rows: [first, second, first], label: (row) => row.name, action: '停用', busy, execute, refresh });
    expect(execute).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledOnce();
    expect(busy.value).toBe(false);
  });
  it('本地树先过滤再排序，保留祖先且不污染数据', () => {
    const tree = [{ ...first, children: [second] }];
    expect(queryLocal(tree, { headerFilters: [{ field: 'name', value: '乙' }] })).toEqual(tree);
    expect(queryLocal([first, second], { headerSort: { field: 'id', asc: false } })).toEqual([second, first]);
    expect(tree[0].children).toEqual([second]);
  });
  it('仅越界时预告操作，边界松手保留分栏', () => {
    expect(panelWidth(1440)).toBe(864);
    expect(panelWidth(760)).toBe(760);
    expect(resizeIntent(1440, 539)).toBe('close');
    expect(resizeIntent(1440, 540)).toBe('resize');
    expect(resizeIntent(1440, 1060)).toBe('resize');
    expect(resizeIntent(1440, 1061)).toBe('full');
  });
  it('分页配置保持数组引用，非法默认值不能替换现行策略', () => {
    const old = { defaultSize: PAGE_SIZE, options: PAGE_SIZE_OPTIONS.map(Number) };
    try {
      const options = PAGE_SIZE_OPTIONS;
      applyPageSettings({ defaultSize: 20, options: [50, 20] });
      applyPageSettings({ defaultSize: 5, options: [20] });
      expect(options).toEqual(['20', '50']);
      expect(PAGE_SIZE).toBe(20);
    } finally {
      applyPageSettings(old);
    }
  });
});

it('所有管理、业务、配置和嵌入表格使用公共实现，分页数量不在页面写死', () => {
  const pages = import.meta.glob(['/src/views/**/*.vue', '/src/components/**/*.vue', '/src/layout/**/*.vue'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;
  expect(Object.keys(pages).length).toBeGreaterThan(30);
  for (const [path, source] of Object.entries(pages)) {
    expect(source, path).not.toMatch(/<(?:a-table|table)(?=[\s>])/i);
    expect(source, path).not.toMatch(/\bpageSize:\s*\d+\b/);
    if (source.includes('<RecordTable')) expect(source, path).not.toMatch(/dataIndex:\s*['"](?:operation|operate|action)['"]/);
  }
});

describe('分栏明细按可用空间选列', () => {
  const columns = [98, 98, 96, 100].map((width) => ({ width }));
  it.each([[268, 2], [359, 2], [360, 3], [459, 3], [460, 4], [800, 4]])('表体可用宽度 %i 时保留 %i 列', (width, count) => {
    expect(fittingColumns(width, columns, 2)).toBe(count);
  });
  it('窄栏保留必填列，不补出被字段权限裁掉的列', () => {
    expect(fittingColumns(150, columns, 2)).toBe(2);
    expect(fittingColumns(150, columns.slice(0, 1), 2)).toBe(1);
    expect(fittingColumns(150, [], 2)).toBe(0);
  });
});
