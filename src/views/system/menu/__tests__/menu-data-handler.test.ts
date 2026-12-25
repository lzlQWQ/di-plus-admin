import { describe, expect, it } from 'vitest';
import { buildMenuTableTree, filterMenuByQueryForm } from '../menu-data-handler';

describe('菜单管理筛选和树结构', () => {
  const group = { id: '1', menuName: '基础档案', menuType: 1, disabledFlag: false };
  const feature = { id: '2', parentId: '1', menuName: '品牌', menuType: 2, visibleFlag: true, disabledFlag: false };
  const action = { id: '3', parentId: '2', menuName: '查询', menuType: 3, disabledFlag: true, apiPerms: 'brand:query' };

  it('按父级挂接多层菜单，筛选后缺少上级时仍保留命中项', () => {
    const tree = buildMenuTableTree([{ ...action }, { ...feature }, { ...group }]);
    expect(tree).toEqual([{ ...group, children: [{ ...feature, children: [action] }] }]);
    const hit = filterMenuByQueryForm([group, feature, action], { keywords: 'brand:', menuType: 3, disabledFlag: 1 });
    expect(buildMenuTableTree(hit)).toEqual([action]);
  });

  it('明确区分未筛选与选择否，并组合匹配可见状态', () => {
    expect(filterMenuByQueryForm([group, feature, action], { disabledFlag: 0, visibleFlag: 1 })).toEqual([feature]);
    expect(filterMenuByQueryForm([group, feature, action], { keywords: '查询', disabledFlag: 0 })).toEqual([]);
  });
});
