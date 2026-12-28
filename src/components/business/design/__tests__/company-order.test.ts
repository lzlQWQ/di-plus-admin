import { describe, expect, it } from 'vitest';
import { effectScope, ref } from 'vue';
import { moveColumn, companyOrder, rememberDefaults, designColumns, bindExtraColumns, extraColumns, personalColumns, permittedColumns } from '../company-order';
describe('个人与公司列顺序', () => {
  it('只保留一个动态列时不恢复固定列，重新进入公司设计仍可找回授权固定列', () => {
    const fixed = [{ dataIndex: 'code' }, { dataIndex: 'secret' }];
    const extra = [{ dataIndex: 'ext_1' }, { dataIndex: 'ext_2' }];
    const saved = [
      { columnKey: 'code', sort: 1, showFlag: false },
      { columnKey: 'ext_1', sort: 2, showFlag: false },
      { columnKey: 'ext_2', sort: 3, showFlag: true, width: 204 },
    ];
    const input = rememberDefaults([] as typeof fixed, fixed, saved);
    const allowed = permittedColumns(input, c => c.dataIndex !== 'secret', { fallback: () => [...fixed] });
    expect(allowed).toBe(input);
    expect(allowed).toEqual([]);
    expect(designColumns(allowed)).toEqual([fixed[0]]);
    expect(personalColumns(allowed, extra, new Set(['ext_1', 'ext_2']))).toEqual([
      { dataIndex: 'ext_2', personalOrder: true, width: 204 },
    ]);
  });
  it('权限过滤清空固定列或补入仓库身份列时也保留动态列设置，未配置时沿用页面默认列', () => {
    const fixed = [{ dataIndex: 'identity' }, { dataIndex: 'secret' }];
    const extra = [{ dataIndex: 'ext_1' }];
    const saved = [{ columnKey: 'ext_1', sort: 2, showFlag: false }];
    const allow = (c: { dataIndex: string }) => c.dataIndex === 'identity';
    const next = rememberDefaults([fixed[1]], fixed, saved);
    const filtered = permittedColumns(next, allow);
    expect(filtered).toEqual([]);
    expect(designColumns(filtered)).toEqual([fixed[0]]);
    expect(personalColumns(filtered, extra, new Set(['ext_1']))).toEqual([]);
    const pinned = permittedColumns(next, allow, { first: fixed[0] });
    expect(pinned).toEqual([fixed[0]]);
    expect(personalColumns(pinned, extra, new Set(['ext_1']))).toEqual([]);
    expect(permittedColumns([], allow, { fallback: () => [...fixed] })).toEqual([fixed[0]]);
  });
  it('按表格实例读取授权动态列，设置不恢复撤权字段，空固定列仍能查回公司布局', () => {
    const known = [{ dataIndex: 'name', title: '名称', personalOrder: true }];
    const saved = [
      { columnKey: 'name', sort: 2, showFlag: true },
      { columnKey: 'ext_a', sort: 1, showFlag: true, width: 208 },
      { columnKey: 'ext_b', sort: 3, showFlag: false },
      { columnKey: 'revoked', sort: 4, showFlag: true },
    ];
    const extra = [{ dataIndex: 'ext_a', title: '用量' }, { dataIndex: 'ext_b', title: '克重' }];
    const base = ref(rememberDefaults([...known], known, saved));
    const scope = effectScope();
    scope.run(() => bindExtraColumns(() => base.value, () => extra));
    expect(extraColumns(base.value)).toEqual(extra);
    expect(extraColumns([...base.value])).toEqual([]);
    const available = personalColumns(base.value, [...known, ...extra], new Set(['ext_a', 'ext_b']));
    expect(available).toEqual([{ ...extra[0], personalOrder: true, width: 208 }, known[0]]);
    expect(designColumns(rememberDefaults([], known, saved))).toEqual(known);
    scope.stop();
    expect(extraColumns(base.value)).toEqual([]);
  });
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
