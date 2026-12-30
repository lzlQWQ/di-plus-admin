import { afterEach, describe, expect, it, vi } from 'vitest';
import { observeTableSpace, pinLeadingColumns, selectionColumnWidth } from '../table-space';

afterEach(() => { vi.unstubAllGlobals(); });

describe('宽表仅保留左侧可见标识', () => {
  const fields = ['itemCode', 'batch'];
  const code = { dataIndex: 'itemCode', width: 168 };
  const batch = { dataIndex: 'batch', width: 168 };
  const amount = { dataIndex: 'amount', width: 134 };
  const columns = [code, batch, amount, { dataIndex: 'price', width: 134 }];
  const pinned = (width: number) => pinLeadingColumns(columns, fields, width, selectionColumnWidth);
  it('宽度含勾选框和滚动条，停靠时只保留一列，手机释放全部可用空间', () => {
    expect(pinned(538)).toEqual([{ ...code, fixed: 'left' }, { ...batch, fixed: 'left' }, amount, columns[3]]);
    expect(pinned(537)).toEqual([{ ...code, fixed: 'left' }, ...columns.slice(1)]);
    expect(pinned(272)).toBe(columns);
    expect(pinned(0)).toBe(columns);
    expect(code).not.toHaveProperty('fixed');
    expect(batch).not.toHaveProperty('fixed');
  });
  it('窄屏不让固定款色挤住后续引用，足够显示长列才锁定', () => {
    const color = { dataIndex: 'color', width: 130 };
    const size = { dataIndex: 'size', width: 108 };
    const ref = { dataIndex: 'ref_size', width: 272 };
    const list = [color, size, amount, ref];
    const pin = (width: number) => pinLeadingColumns(list, ['color', 'size'], width, selectionColumnWidth);
    expect(pin(350)).toBe(list);
    expect(pin(469)).toBe(list);
    expect(pin(470)).toEqual([{ ...color, fixed: 'left' }, size, amount, ref]);
    expect(pin(578)).toEqual([{ ...color, fixed: 'left' }, { ...size, fixed: 'left' }, amount, ref]);
  });
  it('隐藏、换序、手动拖宽、原有固定列及只有标识列的场景都不强行锁列', () => {
    expect(pinLeadingColumns([batch, amount], fields, 540, 0)).toEqual([{ ...batch, fixed: 'left' }, amount]);
    expect(pinLeadingColumns([batch, amount, code], fields, 540, 0)).toEqual([{ ...batch, fixed: 'left' }, amount, code]);
    for (const input of [[amount, code], [{ ...code, width: 750 }, amount], [code, { ...amount, fixed: 'right' }], [code]]) {
      expect(pinLeadingColumns(input, fields, 760, 0)).toBe(input);
    }
    expect(pinLeadingColumns(columns, [], 760, 0)).toBe(columns);
  });
});

function observeList(embedded = false, inPanel = false, fitRows = false, dialog?: { offsetHeight: number; maxHeight: string }) {
  const targets = new Set<object>();
  const footer = { offsetHeight: 46, isConnected: true, marginTop: 0 };
  const content = {};
  const header = { offsetHeight: 40 };
  const toolbar = {};
  const query = {};
  const layout = {
    closest: (selector: string) => selector === '.record-panel.centered[data-fit-table]' ? dialog : null,
    classList: { contains: (name: string) => inPanel && name === 'record-panel-body' },
    children: [content],
    clientHeight: 650,
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 80 }),
    querySelectorAll: () => [toolbar, query],
  };
  const host = {
    parentElement: layout,
    querySelector: () => footer,
    querySelectorAll: () => [{}],
  };
  const table = {
    parentElement: host,
    isConnected: true,
    offsetWidth: 1120,
    style: { minHeight: '', setProperty: vi.fn(), removeProperty: vi.fn() },
    getBoundingClientRect: () => ({ top: 280 }),
    querySelector: () => header,
    closest: (selector: string) => selector.includes('.admin-layout-content') ? layout : selector === '.variant' && embedded,
    compareDocumentPosition: () => 4,
  };
  let resize: () => void;
  let frame: () => void;
  vi.stubGlobal('Node', { DOCUMENT_POSITION_FOLLOWING: 4 });
  vi.stubGlobal('getComputedStyle', (el: object) => ({
    maxHeight: el === dialog ? dialog.maxHeight : 'none',
    paddingBottom: '0', borderBottomWidth: '0', marginBottom: '0', marginTop: el === footer ? footer.marginTop + 'px' : '0',
  }));
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
    frame = run;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('ResizeObserver', class {
    constructor(update: () => void) { resize = update; }
    observe(el: object) { targets.add(el); }
    unobserve(el: object) { targets.delete(el); }
    disconnect() { targets.clear(); }
  });
  const setHeight = vi.fn();
  const stop = observeTableSpace(table as unknown as HTMLElement, setHeight, fitRows);
  return { setHeight, stop, targets, table, header, footer, query, toolbar, layout, content, flush: () => { resize(); frame(); } };
}

describe('分页表区域随控件实际尺寸变化', () => {
  it('档案摘要延迟出现以及分页外边距变化后按面板重新分配高度', () => {
    const { setHeight, targets, content, table, footer, layout, flush, stop } = observeList(false, true);
    expect(targets.has(content)).toBe(true);
    flush();
    expect(setHeight).toHaveBeenLastCalledWith(357);
    table.getBoundingClientRect = () => ({ top: 306 });
    footer.marginTop = 12;
    flush();
    expect(setHeight).toHaveBeenLastCalledWith(319);
    layout.clientHeight = 420;
    flush();
    expect(setHeight).toHaveBeenLastCalledWith(156);
    layout.clientHeight = 780;
    flush();
    expect(setHeight).toHaveBeenLastCalledWith(449);
    stop?.();
    expect(targets.size).toBe(0);
  });
  it('短页与长页使用相同表体空间，查询和分页换行、固定表头替换后重新计算', () => {
    const { setHeight, stop, targets, table, header, footer, query, toolbar, flush } = observeList();
    flush();
    expect(targets.has(query) && targets.has(toolbar) && targets.has(header)).toBe(true);
    expect(table.style.minHeight).toBe('400px');
    expect(setHeight).toHaveBeenLastCalledWith(357);
    expect(table.style.setProperty).toHaveBeenLastCalledWith('--record-body-height', '357px');
    const fixedHeader = { offsetHeight: 60 };
    table.querySelector = () => fixedHeader;
    table.getBoundingClientRect = () => ({ top: 322 });
    footer.offsetHeight += 40;
    flush();
    expect(targets.has(header)).toBe(false);
    expect(targets.has(fixedHeader)).toBe(true);
    expect(table.style.minHeight).toBe('318px');
    expect(setHeight).toHaveBeenLastCalledWith(255);
    expect(table.style.setProperty).toHaveBeenLastCalledWith('--record-body-height', '255px');
    stop?.();
    expect(targets.size).toBe(0);
    expect(table.style.removeProperty).toHaveBeenCalledWith('--record-body-height');
  });

  it('短表居中窗口初次为空和填入数据时保持同一高度上限', () => {
    const dialog = { offsetHeight: 400, maxHeight: '800px' };
    const { setHeight, stop, layout, flush } = observeList(false, true, true, dialog);
    layout.clientHeight = 250;
    flush();
    expect(setHeight).toHaveBeenLastCalledWith(357);
    dialog.offsetHeight = 650;
    layout.clientHeight = 500;
    flush();
    expect(setHeight).toHaveBeenLastCalledWith(357);
    dialog.maxHeight = 'none';
    flush();
    expect(setHeight).toHaveBeenLastCalledWith(207);
    stop?.();
  });
  it('按行高显示的审批表不撑大空白，同时随可用宽高约束长表', () => {
    const { setHeight, stop, table, layout, flush } = observeList(false, true, true);
    flush();
    expect(setHeight).toHaveBeenLastCalledWith(357);
    expect(table.style.minHeight).toBe('');
    expect(table.style.setProperty).not.toHaveBeenCalled();
    layout.clientHeight = 410;
    flush();
    expect(setHeight).toHaveBeenLastCalledWith(156);
    expect(table.style.setProperty).not.toHaveBeenCalled();
    stop?.();
  });
  it('嵌入明细只限制滚动高度，短表保留自然高度', () => {
    const { setHeight, stop, table, flush } = observeList(true);
    flush();
    expect(setHeight).toHaveBeenCalledWith(273);
    expect(table.style.setProperty).not.toHaveBeenCalled();
    stop?.();
  });
});
