import { afterEach, describe, expect, it, vi } from 'vitest';
import { leadingTabOffset, restoreLeadingTabs } from '../tab-viewport';

function box(left: number, right: number) {
  return { scrollLeft: 0, clientWidth: right - left, getBoundingClientRect: () => ({ left, right, width: right - left }) } as HTMLElement;
}

function fixture(width: number, activeEnd: number, focusEnd?: number) {
  const first = box(-120, -50);
  const active = box(activeEnd - 80, activeEnd);
  const button = { focus: vi.fn(), click: vi.fn(), dispatchEvent: vi.fn() };
  first.querySelector = vi.fn(() => button) as unknown as HTMLElement['querySelector'];
  const view = Object.assign(box(30, 30 + width), {
    ownerDocument: { activeElement: focusEnd == null ? null : box(focusEnd - 50, focusEnd) },
    contains: () => focusEnd != null,
    querySelector: (selector: string) => selector.endsWith('-active') ? active : first,
  });
  const panel = { querySelectorAll: () => [view] } as unknown as HTMLElement;
  return { view, first, active, button, panel };
}

afterEach(() => vi.unstubAllGlobals());

describe('详情页签可视范围', () => {
  it('恢复桌面宽度后，使用原生页签定位，不改变输入焦点或切换分组', () => {
    vi.stubGlobal('FocusEvent', Event);
    const { panel, button } = fixture(1080, 380);
    restoreLeadingTabs(panel);
    expect(button.dispatchEvent).toHaveBeenCalledTimes(1);
    expect(button.dispatchEvent.mock.calls[0][0]).toMatchObject({ type: 'focus', bubbles: false });
    expect(button.click).not.toHaveBeenCalled();
    expect(button.focus).not.toHaveBeenCalled();
  });

  it.each([
    [0, 250, false],
    [360, 380, false],
    [500, 380, true],
    [500, 380.25, false],
    [1080, 1380, false],
  ])('可用宽度 %i，当前项右边界 %f，能否回首项 %s', (width, end, expected) => {
    const { view, first, active } = fixture(width, end);
    expect(leadingTabOffset(view, first, active) === 0).toBe(expected);
  });

  it('键盘正聚焦靠右的其他页签时，不把焦点推到视区外', () => {
    const { panel, button } = fixture(550, 380, 475);
    restoreLeadingTabs(panel);
    expect(button.dispatchEvent).not.toHaveBeenCalled();
  });

  it('首项已经完整显示时不再次定位', () => {
    const { view, active } = fixture(1080, 380);
    expect(leadingTabOffset(view, box(30, 95), active)).toBeUndefined();
  });

  it.each([1, 1.25, 1.5])('原生档案页签在 %f 倍缩放时保留足够的右侧空间', (zoom) => {
    const view = Object.assign(box(0, 361 * zoom), { ownerDocument: { activeElement: null }, scrollLeft: 50, clientWidth: 361 });
    const first = box(-34 * zoom, 22 * zoom);
    const active = box(262.69 * zoom, 318.69 * zoom);
    expect(leadingTabOffset(view, first, active)).toBe(8);
  });
});
