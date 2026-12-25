import { describe, expect, it } from 'vitest';
import { moveColumn, companyOrder, rememberDefaults, designColumns } from '../company-order';
describe('个人与公司列顺序', () => {
  it('公司设计能找回个人隐藏列，个人选择仍保留', () => {
    const original = [{ key: 'name' }, { key: 'code' }];
    const visible = rememberDefaults([{ key: 'name' }], original);
    expect(designColumns(visible)).toEqual(original);
    expect(visible).toEqual([{ key: 'name' }]);
    expect(designColumns([{ key: 'name' }])).toEqual([{ key: 'name' }]);
  });
  const cols = [{ key: 'b', personalOrder: true }, { key: 'a', personalOrder: true }, { key: 'new' }];
  const key = (col: { key: string }) => col.key;
  it('新列使用公司位置，其余保留个人顺序', () => {
    expect(companyOrder(cols, ['a', 'new', 'b'], key, false).map(key)).toEqual(['b', 'new', 'a']);
  });
  it('公司编辑忽略个人顺序，不修改个人列', () => {
    expect(companyOrder(cols, ['a', 'new', 'b'], key, true).map(key)).toEqual(['a', 'new', 'b']);
    expect(cols.map(key)).toEqual(['b', 'a', 'new']);
  });
});

it('拖动列可跨越多行，保留暂时缺席的列，不改输入', () => {
  const old = ['a', 'other', 'b', 'c'];
  expect(moveColumn(['a', 'b', 'c'], 2, 0, old)).toEqual(['c', 'other', 'a', 'b']);
  expect(moveColumn(['a', 'b', 'c'], 0, 2, [])).toEqual(['b', 'c', 'a']);
  expect(moveColumn(['a', 'b'], 0, -1, old)).toEqual(old);
  expect(old).toEqual(['a', 'other', 'b', 'c']);
});
