import { afterEach, describe, expect, it, vi } from 'vitest';
import { focusTableRow } from '../row-focus';

afterEach(() => vi.unstubAllGlobals());

function fixture() {
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible', overflowX: 'auto', overflowY: 'auto' }));
  const body = {
    clientHeight: 200, clientWidth: 450, scrollHeight: 600, scrollWidth: 800,
    clientTop: 0, clientLeft: 0, scrollLeft: 100,
    getBoundingClientRect: () => ({ top: 100, left: 20 }),
  };
  const base = {
    isConnected: true, getClientRects: () => [{}], parentElement: body,
    ownerDocument: { documentElement: { clientWidth: 1000, clientHeight: 700 } },
    getBoundingClientRect: () => ({ top: 120, bottom: 168, left: 88, right: 240 }),
  };
  const table = {} as HTMLElement;
  const key = '新"行] / 9999999999999999901';
  const row = {
    ...base, dataset: { rowKey: key }, scrollIntoView: vi.fn(),
    closest: (selector: string) => selector === '.ant-table-wrapper' ? table : selector.includes('.ant-table-body') ? body : null,
    querySelector: vi.fn(),
  };
  const nested = { ...row, closest: () => ({}) };
  Object.assign(table, { querySelectorAll: () => [nested, row] });
  const input = (dataset: { field?: string; materialField?: string }, disabled = false) => ({
    ...base, dataset, focus: vi.fn(), scrollIntoView: vi.fn(),
    matches: (selector: string) => selector.includes(':disabled') ? disabled : selector.startsWith('input'),
    closest: (selector: string) => selector === 'tr[data-row-key]' ? row : null,
  });
  const blocked = input({ field: 'locked' }, true);
  const primary = input({ field: 'name' });
  const quantity = input({ materialField: 'qty' });
  const candidates = vi.fn((selector: string) => {
    if (selector.startsWith('input')) {
      expect(selector).toContain('[type="checkbox"]');
      expect(selector).toContain('[type="radio"]');
    }
    return [blocked, primary, quantity];
  });
  Object.assign(row, { matches: () => false, querySelectorAll: candidates });
  return { table, row, body, key, blocked, primary, quantity, candidates };
}

describe('定位已渲染的明细行', () => {
  it('只在本表查找原始键，支持指定字段，已可见时不移动滚动条', () => {
    const { table, key, row, quantity, primary } = fixture();
    expect(focusTableRow(table, key, 'qty')).toBe(true);
    expect(quantity.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(primary.focus).not.toHaveBeenCalled();
    expect(quantity.scrollIntoView).not.toHaveBeenCalled();
    expect(row.scrollIntoView).not.toHaveBeenCalled();
  });

  it('匹配数字零键，指定字段禁用时退到首个可编辑项，避让固定列', () => {
    const { table, row, blocked, primary, body } = fixture();
    row.dataset.rowKey = '0';
    row.querySelector.mockImplementation((selector: string) => selector.includes('left-last') ? {
      getBoundingClientRect: () => ({ right: 150 }),
    } : null);
    expect(focusTableRow(table, 0, 'locked')).toBe(true);
    expect(primary.focus).toHaveBeenCalledOnce();
    expect(blocked.focus).not.toHaveBeenCalled();
    expect(body.scrollLeft).toBe(30);
  });

  it('目标在表体外但仍在窗口内时最近滚动，上传回调只滚动，不抢焦点', () => {
    const { table, row, key, primary, candidates } = fixture();
    row.getBoundingClientRect = () => ({ top: 305, bottom: 350, left: 200, right: 410 });
    expect(focusTableRow(table, key, undefined, false)).toBe(true);
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
    expect(candidates).not.toHaveBeenCalled();
    expect(primary.focus).not.toHaveBeenCalled();
  });

  it('不操作未渲染、隐藏、嵌套子表或已卸载的同键行', () => {
    const { table, row, key, candidates } = fixture();
    expect(focusTableRow(undefined, key)).toBe(false);
    expect(focusTableRow(table, '其他行')).toBe(false);
    row.isConnected = false;
    expect(focusTableRow(table, key)).toBe(false);
    row.isConnected = true;
    row.getClientRects = () => [];
    expect(focusTableRow(table, key)).toBe(false);
    expect(row.scrollIntoView).not.toHaveBeenCalled();
    expect(candidates).not.toHaveBeenCalled();
  });
});
