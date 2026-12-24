import { expect, it, vi } from 'vitest';
import { useMenuEntries } from '../use-menu-entries';
const user = vi.hoisted(() => ({
  permissionsReady: false,
  getMenuRouterList: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id })),
  getMenuTree: [
    {
      id: '1',
      menuName: '物料管理',
      visibleFlag: true,
      children: [
        { id: 'a', menuName: '面料档案', visibleFlag: true, path: '/fabric' },
        { id: 'b', menuName: '辅料档案', visibleFlag: false, path: '/accessory' },
        { id: 'c', disabledFlag: true, visibleFlag: true, path: '/disabled' },
        { id: 'd', deletedFlag: true, visibleFlag: true, path: '/deleted' },
        { id: 'x', visibleFlag: true, path: '/denied' },
      ],
    },
    { id: '2', visibleFlag: false, children: [{ id: 'e', visibleFlag: true, path: '/child' }] },
  ],
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
it('首页和搜索均等待权限就绪，只列出可见、可路由且祖先可见的菜单', () => {
  expect(useMenuEntries().value).toEqual([]);
  user.permissionsReady = true;
  expect(useMenuEntries().value).toEqual([
    { value: 'a', title: '物料管理 / 面料档案', label: '面料档案', path: '/fabric', group: '物料管理', groupId: '1' },
  ]);
});
