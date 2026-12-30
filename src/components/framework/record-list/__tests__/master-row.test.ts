import { expect, it, vi } from 'vitest';
import { masterRow } from '../master-row';

it('主从行仅把当前行或未选择时的首行放入键盘顺序', () => {
  const select = vi.fn();
  expect(masterRow(true, false, select)).toMatchObject({ tabindex: 0, 'aria-selected': true });
  expect(masterRow(false, true, select)).toMatchObject({ tabindex: 0, 'aria-selected': false });
  expect(masterRow(false, false, select).tabindex).toBe(-1);
});

it('Enter 和空格各选择一次，忽略长按、勾选和双击的第二次点击', () => {
  const select = vi.fn();
  const row = masterRow(false, true, select);
  const cell = { closest: () => null };
  row.onClick({ target: cell, detail: 1 } as unknown as MouseEvent);
  row.onClick({ target: cell, detail: 2 } as unknown as MouseEvent);
  row.onClick({ target: { closest: () => cell }, detail: 1 } as unknown as MouseEvent);
  expect(select).toHaveBeenCalledTimes(1);
  const key = (value: string, target: object = row, repeat = false) => {
    row.onKeydown({ currentTarget: row, target, key: value, repeat, preventDefault: vi.fn() } as unknown as KeyboardEvent);
  };
  key('Enter');
  key(' ');
  key('Enter', cell);
  key(' ', row, true);
  expect(select).toHaveBeenCalledTimes(3);
});
