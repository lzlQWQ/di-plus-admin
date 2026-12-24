import { describe, expect, it } from 'vitest';
import { moveRow, navigationRows, outline, positions, type LayoutRow } from '../menu-layout';

const seed = [
  ['1', '0', '档案', 1], ['2', '0', '物料', 1], ['3', '1', '工序', 1],
  ['9007199254740999', '3', '工序组档案', 2], ['5', '2', '库存', 2], ['6', '5', '查询', 3],
] as const;
const rows = navigationRows(seed.map(([id, parentId, menuName, menuType], sort) => ({
  id, parentId, menuName, menuType, sort, disabledFlag: false, visibleFlag: true,
})));

describe('菜单拖动', () => {
  it('保留字符串主键，排除权限点，并按完整父链提供定位', () => {
    expect(positions(rows).map((row) => row.id)).toEqual(['1', '3', '9007199254740999', '2', '5']);
    expect(outline(rows)[2].path).toBe('档案 / 工序 / 工序组档案');
  });
  it('整组移动不改变原始快照或下级关联', () => {
    const result = moveRow(rows, '1', '2', 'after') as LayoutRow[];
    expect(positions(result).map((row) => row.id)).toEqual(['2', '5', '1', '3', '9007199254740999']);
    expect(positions(rows)[0].id).toBe('1');
  });
  it('允许跨目录、插入前方和回到顶级', () => {
    const next = moveRow(rows, '3', '5', 'before') as LayoutRow[];
    expect(positions(next)[2]).toMatchObject({ id: '3', parentId: '1', targetParentId: '2' });
    expect(positions(moveRow(next, '3', '0', 'inside') as LayoutRow[])[3].targetParentId).toBe('0');
  });
  it('阻止环、移动到页面、隐藏目录和同级重名', () => {
    expect(moveRow(rows, '1', '3', 'inside')).toContain('下级');
    expect(moveRow(rows, '1', '5', 'inside')).toContain('目录');
    expect(moveRow(rows.map((row) => ({ ...row, visibleFlag: false })), '1', '2', 'inside')).toContain('可见');
    expect(moveRow(rows.map((row) => ({ ...row, menuName: '同名' })), '3', '2', 'inside')).toContain('同名');
  });
});
