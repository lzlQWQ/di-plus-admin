import { describe, expect, it } from 'vitest';
import { designRights, modules, type Module } from '../modules';

describe('公司设计操作', () => {
  const user = (...points: string[]) => ({ permissionsReady: true, hasPermission: (code: string) => points.includes(code) });
  it('业务查询和编辑页面都是前提，发布不能代替操作权', () => {
    const query = 'order:productionorder:query';
    const edit = 'design:productionOrder:edit';
    const publish = 'design:productionOrder:publish';
    expect(designRights('productionOrder', user(edit, publish)).publish).toBe(false);
    expect(designRights('productionOrder', user(query, publish)).edit).toBe(false);
    const rights = designRights('productionOrder', user(query, edit, publish, 'design:productionOrder:layout'));
    expect(rights).toEqual({ edit: true, fields: false, layout: true, buttons: false, required: false, rows: false, remove: false, publish: true });
  });
  it('共享菜单不同资源独立授权，权限刷新期间收起入口', () => {
    const role = user('product:color:query', 'design:productColor:edit', 'design:productColor:fields');
    expect(designRights('productColor', role).fields).toBe(true);
    expect(designRights('productColorCategory', role).fields).toBe(false);
    expect(designRights('productColor', { ...role, permissionsReady: false }).edit).toBe(false);
  });
  it('只读来源页不出现设计入口', () => {
    for (const key of Object.keys(modules) as Module[]) {
      expect(designRights(key, { permissionsReady: true, hasPermission: () => true }).edit).toBe(modules[key].source === key);
    }
  });
});
