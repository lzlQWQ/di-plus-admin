import { describe, it, expect } from 'vitest';
import { access, changes, display } from '/@/constants/business/product/pattern/pattern-const';
import type { PatternVO } from '/@/api/business/product/pattern/pattern-model';

describe('版单与工艺库', () => {
  it('费率撤权时不显示可用于筛选或排序的合计工价列，仍可查标准工时', () => {
    const user = {
      permissionsReady: true,
      hasPermission: () => true,
      canViewField: (_resource: string, key: string) => key !== 'rate',
      canEditField: () => false,
    };
    for (const resource of ['productPattern', 'productCraftBank'] as const) {
      const rights = access(resource, user);
      expect(rights.view('totalSeconds')).toBe(true);
      expect(rights.view('totalPrice')).toBe(false);
    }
  });
  const old: PatternVO = { id: '1', version: 1, remark: '原版', itemId: '455', actions: [{ id: '21', rate: '1', motion: '取片', price: '3' }] };
  it('隐藏列及只读计算列不回传，允许显式清除和零费率', () => {
    const row = { ...old, remark: undefined, actions: [{ id: '21', motion: '不允许', rate: '0', price: '99' }] };
    expect(
      changes(
        row,
        old,
        (k) => k !== 'motion',
        () => false
      )
    ).toEqual({ remark: null, actions: [{ id: '21', rate: '0' }] });
  });
  it('动态列变化只提交对应行补丁', () => {
    expect(
      changes(
        old,
        old,
        () => true,
        (_group, _current, _before, output) => {
          Object.assign(output, { rowExtensions: { ext_note: ['样品'] } });
          return true;
        }
      )
    ).toEqual({ actions: [{ id: '21', rowExtensions: { ext_note: ['样品'] } }] });
  });
  it('删除行只在该组允许编辑时生效，新增行舍弃客户端草稿键', () => {
    expect(
      changes(
        { ...old, actions: [] },
        old,
        (k) => k !== 'actions',
        () => false
      )
    ).toEqual({});
    expect(
      changes(
        { ...old, actions: [] },
        old,
        () => true,
        () => false
      )
    ).toEqual({ actions: [] });
    expect(
      changes(
        { actions: [{ localKey: 'draft-1', motion: '取片' }] },
        undefined,
        () => true,
        () => false
      )
    ).toEqual({ actions: [{ motion: '取片' }] });
  });
  it('新增填写权与修改分开，关联权限撤回后不展示来源主键', () => {
    const user = {
      permissionsReady: true,
      hasPermission: (key: string) => key !== 'product:item:query',
      canViewField: () => true,
      canEditField: (key: string) => key.endsWith('Create'),
    };
    const rights = access('productPattern', user);
    expect(rights.write('name', true)).toBe(true);
    expect(rights.write('name', false)).toBe(false);
    expect(rights.view('itemId')).toBe(false);
    expect(display(old, 'itemId')).toBeUndefined();
  });
});
