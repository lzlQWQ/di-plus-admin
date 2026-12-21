import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useUserStore } from '../user';
import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
import localKey from '/@/constants/local-storage-key-const';

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('/@/utils/local-util', () => ({
  localRead: (key: string) => storage.get(key) || '',
  localSave: (key: string, value: string) => storage.set(key, value),
  localRemove: (key: string) => storage.delete(key),
}));
vi.mock('/@/api/support/message-api', () => ({ messageApi: { queryUnreadCount: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));

const home = { name: HOME_PAGE_NAME, query: {} };
const menus = { name: '9007199254740993111', meta: { title: '菜单管理', icon: 'MenuOutlined' }, query: { page: '2' } };
const users = { name: '9007199254740993222', meta: { title: '用户管理', icon: 'UserOutlined' }, query: { domain: 'ADMIN' } };

beforeEach(() => {
  storage.clear();
  setActivePinia(createPinia());
});

describe('真实用户 Store 标签导航', () => {
  it('两个路由保存各自路由标识和图标，并持久化完整标签', () => {
    const store = useUserStore();
    store.setTagNav(menus, home);
    store.setTagNav(users, menus);
    expect(store.tagNav).toMatchObject([
      { menuName: menus.name, menuIcon: menus.meta.icon, menuQuery: menus.query },
      { menuName: users.name, menuIcon: users.meta.icon, menuQuery: users.query },
    ]);
    expect(JSON.parse(storage.get(localKey.USER_TAG_NAV)!)).toEqual(store.tagNav);
    expect(store.getTagNav.map((tag) => tag.menuName)).toEqual([HOME_PAGE_NAME, menus.name, users.name]);
  });

  it('重复进入同一路由更新查询和来源，不追加重复标签', () => {
    const store = useUserStore();
    store.setTagNav(menus, home);
    store.setTagNav(users, menus);
    store.setTagNav({ ...menus, query: { page: '3' } }, users);
    expect(store.tagNav).toHaveLength(2);
    expect(store.tagNav![0]).toMatchObject({ menuName: menus.name, menuQuery: { page: '3' }, fromMenuName: users.name, fromMenuQuery: users.query });
  });

  it('关闭指定路由只移除该标签和其缓存，另一标签保持可用', () => {
    const store = useUserStore();
    store.setTagNav(menus, home);
    store.setTagNav(users, menus);
    store.pushKeepAliveIncludes(menus.name);
    store.pushKeepAliveIncludes(users.name);
    store.closeTagNav(menus.name, false);
    expect(store.tagNav).toHaveLength(1);
    expect(store.tagNav![0]).toMatchObject({ menuName: users.name, menuIcon: users.meta.icon, menuQuery: users.query });
    expect(store.keepAliveIncludes).toEqual([users.name]);
    expect(JSON.parse(storage.get(localKey.USER_TAG_NAV)!)).toEqual(store.tagNav);
  });

  it('未登录时部门字段为空，登录后保留部门雪花主键字符串与名称，退出后复位', () => {
    const store = useUserStore();
    expect(store.departmentId).toBeUndefined();
    expect(store.departmentName).toBe('');

    store.setUserLoginInfo({
      token: 'dept-token',
      id: '90071992547409991',
      departmentId: '90071992547409999',
      departmentName: '研发部',
      avatar: '',
      username: 'dept_admin',
      realName: '研发管理员',
      phone: '13800138000',
      needUpdatePwdFlag: false,
      administratorFlag: false,
      lastLoginIp: '',
      lastLoginIpRegion: '',
      lastLoginUserAgent: '',
      lastLoginTime: '',
      menuList: [],
    });
    expect(store.departmentId).toBe('90071992547409999');
    expect(store.departmentName).toBe('研发部');

    store.logout();
    expect(store.departmentId).toBeUndefined();
    expect(store.departmentName).toBe('');
  });
});
