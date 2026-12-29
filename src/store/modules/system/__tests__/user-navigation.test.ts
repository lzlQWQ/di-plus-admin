import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useUserStore } from '../user';
import { buildRoutes, handleCrossTabStorageChange, router } from '/@/router';
import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
import localKey from '/@/constants/local-storage-key-const';
import { getCurrentLoginStamp, rotateLoginStamp } from '/@/lib/session-response';
import type { LoginResultInput, MenuVo } from '/@/types/user';

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('nprogress', () => ({ default: { start: vi.fn(), done: vi.fn() } }));
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  return { ...actual, createWebHashHistory: actual.createMemoryHistory };
});
vi.mock('/@/utils/local-util', () => ({
  localRead: (key: string) => storage.get(key) || '',
  localSave: (key: string, value: string) => storage.set(key, value),
  localRemove: (key: string) => storage.delete(key),
}));
vi.mock('/@/api/support/message-api', () => ({ messageApi: { queryUnreadCount: vi.fn().mockResolvedValue({ data: 0 }) } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/layout/index.vue', () => ({ default: { name: 'MockLayout', render: () => null }, __esModule: true, __vccOpts: {} }));
vi.mock('/@/views/system/40X/404.vue', () => ({ default: { name: 'Mock404', render: () => null }, __esModule: true, __vccOpts: {} }));
vi.mock('/@/views/system/40X/403.vue', () => ({ default: { name: 'Mock403', render: () => null }, __esModule: true, __vccOpts: {} }));
vi.mock('/@/views/system/login3/login.vue', () => ({ default: { name: 'MockLogin', render: () => null }, __esModule: true, __vccOpts: {} }));
vi.mock('/@/views/system/home/index.vue', () => ({ default: { name: 'MockHome', render: () => null }, __esModule: true, __vccOpts: {} }));
vi.mock('/@/views/system/account/index.vue', () => ({ default: { name: 'MockAccount', render: () => null }, __esModule: true, __vccOpts: {} }));
vi.mock('/@/layout/help-doc-layout.vue', () => ({ default: { name: 'MockHelpLayout', render: () => null }, __esModule: true, __vccOpts: {} }));

const home = { name: HOME_PAGE_NAME, query: {} };
const menus = { name: '9007199254740993111', meta: { title: '菜单管理', icon: 'MenuOutlined' }, query: { page: '2' } };
const users = { name: '9007199254740993222', meta: { title: '用户管理', icon: 'UserOutlined' }, query: { domain: 'ADMIN' } };

function createLoginPayload(overrides: Partial<LoginResultInput> = {}): LoginResultInput {
  return {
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
    fieldPermissions: [],
    ...overrides,
  };
}

function createMenu(overrides: Partial<MenuVo>): MenuVo {
  return {
    id: '1',
    parentId: '0',
    menuNo: 'M1',
    menuName: '菜单',
    menuType: MENU_TYPE_ENUM.MENU.value,
    visibleFlag: true,
    disabledFlag: false,
    ...overrides,
  };
}

beforeEach(() => {
  storage.clear();
  setActivePinia(createPinia());
  useUserStore().clearLocalSession();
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

  it('旧响应缺失 fieldPermissions 不开放查看或编辑，空数组为有效未授权结果', () => {
    const store = useUserStore();
    expect(store.permissionsReady).toBe(false);
    expect(store.canViewField('systemUser', 'phone')).toBe(false);
    expect(store.canEditField('systemUser', 'phone')).toBe(false);

    // 旧响应缺少 fieldPermissions 数组，即使 administratorFlag 为 true 也不放开受控字段
    const legacyPayload = createLoginPayload({ administratorFlag: true });
    delete legacyPayload.fieldPermissions;
    store.setUserLoginInfo(legacyPayload);
    expect(store.permissionsReady).toBe(false);
    expect(store.canViewField('systemUser', 'phone')).toBe(false);
    expect(store.canEditField('systemUser', 'phone')).toBe(false);

    // 显式返回空数组表示已加载但未授权任何字段
    store.setUserLoginInfo(createLoginPayload({ token: 'empty-grant-token', fieldPermissions: [] }));
    expect(store.permissionsReady).toBe(true);
    expect(store.canViewField('systemUser', 'phone')).toBe(false);
    expect(store.canEditField('systemUser', 'phone')).toBe(false);

    // 显式返回字段权限数组，切换身份后整体替换索引，且仅修改不查看不得放开编辑
    store.setUserLoginInfo(
      createLoginPayload({
        token: 'granted-token',
        fieldPermissions: [
          { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false },
          { resourceCode: 'systemUser', fieldCode: 'remark', canView: true, canEdit: true },
          { resourceCode: 'systemUser', fieldCode: 'email', canView: false, canEdit: true },
        ],
      })
    );
    expect(store.permissionsReady).toBe(true);
    expect(store.canViewField('systemUser', 'phone')).toBe(true);
    expect(store.canEditField('systemUser', 'phone')).toBe(false);
    expect(store.canViewField('systemUser', 'remark')).toBe(true);
    expect(store.canEditField('systemUser', 'remark')).toBe(true);
    expect(store.canViewField('systemUser', 'email')).toBe(false);
    expect(store.canEditField('systemUser', 'email')).toBe(false);

    // 整体替换后旧字段权限立即失效
    store.setUserLoginInfo(
      createLoginPayload({
        token: 'next-token',
        fieldPermissions: [{ resourceCode: 'systemUser', fieldCode: 'realName', canView: true, canEdit: false }],
      })
    );
    expect(store.canViewField('systemUser', 'remark')).toBe(false);
    expect(store.canViewField('systemUser', 'realName')).toBe(true);
  });

  it('支持无角色仅个人授权、同一操作重复授予去重及规范化已授页面路由', () => {
    const store = useUserStore();
    // 仅个人单授操作（无页面、无角色）
    store.setUserLoginInfo(
      createLoginPayload({
        token: 'direct-point-only',
        menuList: [
          createMenu({
            id: '301',
            parentId: '201',
            menuName: '查询员工',
            menuType: MENU_TYPE_ENUM.POINTS.value,
            webPerms: 'system:user:query',
          }),
          createMenu({
            id: '301',
            parentId: '201',
            menuName: '查询员工重复ID',
            menuType: MENU_TYPE_ENUM.POINTS.value,
            webPerms: 'system:user:query',
          }),
          createMenu({
            id: '302',
            parentId: '201',
            menuName: '查询员工重复权限码',
            menuType: MENU_TYPE_ENUM.POINTS.value,
            webPerms: 'system:user:query',
          }),
          createMenu({
            id: '303',
            parentId: '201',
            menuName: '停用操作',
            menuType: MENU_TYPE_ENUM.POINTS.value,
            webPerms: 'system:user:disabled',
            disabledFlag: true,
          }),
        ],
        fieldPermissions: [{ resourceCode: 'systemUser', fieldCode: 'realName', canView: true, canEdit: false }],
      })
    );
    expect(store.menuTree).toEqual([]);
    expect(store.menuRouterList).toEqual([]);
    expect(store.pointsList).toHaveLength(1);
    expect(store.hasPermission('system:user:query')).toBe(true);
    expect(store.hasPermission('system:user:disabled')).toBe(false);
    expect(store.canViewField('systemUser', 'realName')).toBe(true);

    // 目录、页面与操作混合时，路由仅包含有效页面，菜单树按父子构建且不污染原数组
    const catalog = createMenu({ id: '10', parentId: '0', menuName: '系统管理', menuType: MENU_TYPE_ENUM.CATALOG.value, path: '/system' });
    const page = createMenu({ id: '20', parentId: '10', menuName: '用户管理', menuType: MENU_TYPE_ENUM.MENU.value, path: '/system/user' });
    const disabledPage = createMenu({
      id: '21',
      parentId: '10',
      menuName: '停用页面',
      menuType: MENU_TYPE_ENUM.MENU.value,
      path: '/system/disabled',
      disabledFlag: true,
    });
    const point = createMenu({
      id: '30',
      parentId: '20',
      menuName: '新增员工',
      menuType: MENU_TYPE_ENUM.POINTS.value,
      webPerms: 'system:user:add',
      path: '/ignored',
    });
    store.setUserLoginInfo(createLoginPayload({ token: 'direct-page', menuList: [catalog, page, disabledPage, point] }));
    expect(store.menuRouterList.map((item) => item.id)).toEqual(['20']);
    expect(store.menuTree).toHaveLength(1);
    expect(store.menuTree[0].children?.map((item) => item.id)).toEqual(['20']);
    expect(catalog.children).toBeUndefined();
  });

  it('getToken 不借用共享令牌，clearLocalSession 与 logout 按归属保护新会话', () => {
    const store = useUserStore();
    const stamp1 = rotateLoginStamp();
    storage.set(localKey.USER_TOKEN, 'token-a');
    store.setUserLoginInfo(createLoginPayload({ token: 'token-a' }), { loginStamp: stamp1, newLogin: true });
    const genAfterLogin = store.sessionGeneration;
    expect(store.getToken).toBe('token-a');
    expect(store.hasBoundSession('token-a', stamp1)).toBe(true);

    // 另一标签换号登录写入新令牌和标记，旧标签调用 clearLocalSession 只清本地不删共享存储
    const stamp2 = rotateLoginStamp();
    storage.set(localKey.USER_TOKEN, 'token-b');
    store.clearLocalSession();
    expect(store.getToken).toBe('');
    expect(store.permissionsReady).toBe(false);
    expect(store.sessionGeneration).toBe(genAfterLogin + 1);
    expect(storage.get(localKey.USER_TOKEN)).toBe('token-b');
    expect(getCurrentLoginStamp()).toBe(stamp2);

    // 同一令牌重新登录后 loginStamp 变更，旧标签调用 logout 也不得删除新会话的共享存储
    store.setUserLoginInfo(createLoginPayload({ token: 'same-token' }), { loginStamp: stamp1, newLogin: true });
    storage.set(localKey.USER_TOKEN, 'same-token');
    const stamp3 = rotateLoginStamp();
    store.logout();
    expect(store.getToken).toBe('');
    expect(storage.get(localKey.USER_TOKEN)).toBe('same-token');
    expect(getCurrentLoginStamp()).toBe(stamp3);

    // 归属一致时 logout 正常清理共享存储
    store.setUserLoginInfo(createLoginPayload({ token: 'same-token' }), { loginStamp: stamp3, newLogin: true });
    store.logout();
    expect(storage.get(localKey.USER_TOKEN)).toBeUndefined();
    expect(storage.get(localKey.LOGIN_STAMP)).toBeUndefined();
  });

  it('同一次登录内刷新个人资料不推进 sessionGeneration，重新登录同一令牌则推进', () => {
    const store = useUserStore();
    const stamp1 = rotateLoginStamp();
    storage.set(localKey.USER_TOKEN, 'same-token');
    store.setUserLoginInfo(createLoginPayload({ token: 'same-token', realName: '甲' }), { loginStamp: stamp1, newLogin: true });
    const gen1 = store.sessionGeneration;

    // 刷新资料（token 和 loginStamp 均不变）
    store.setUserLoginInfo(createLoginPayload({ token: 'same-token', realName: '甲改名' }));
    expect(store.sessionGeneration).toBe(gen1);
    expect(store.realName).toBe('甲改名');

    // 同一令牌重新登录（新 loginStamp）
    const stamp2 = rotateLoginStamp();
    store.setUserLoginInfo(createLoginPayload({ token: 'same-token', realName: '甲重登' }), { loginStamp: stamp2, newLogin: true });
    expect(store.sessionGeneration).toBe(gen1 + 1);
  });

  it('已授权但尚未发布的页面保留菜单位置，真实页面、外链、无权页面和未知路径不被替换', async () => {
    const unavailable = (await import('/@/views/system/40X/unavailable.vue')).default;
    const missing = ['node', 'period', 'workflow'].map((name, index) =>
      createMenu({
        id: 'missing-' + index,
        menuName: name,
        path: '/business/aps/' + name + '/list',
        component: '/business/not-published/' + name + '/list.vue',
        cacheFlag: true,
      })
    );
    buildRoutes([
      ...missing,
      createMenu({ id: 'ready', path: '/existing', component: 'system/home/index.vue', cacheFlag: true }),
      createMenu({ id: 'external', path: '/embed', frameFlag: true }),
      createMenu({ id: 'revoked', path: '/revoked', disabledFlag: true }),
    ]);
    for (const menu of missing) {
      const target = router.resolve({ name: menu.id });
      expect(target.path).toBe(menu.path);
      expect(target.meta.title).toBe(menu.menuName);
      expect(target.meta.keepAlive).toBe(false);
      expect(target.matched.at(-1)?.components?.default).toBe(unavailable);
    }
    expect(router.resolve('/existing').matched.at(-1)?.components?.default).toBeTypeOf('function');
    expect(router.resolve('/existing').meta.keepAlive).toBe(true);
    expect(router.resolve('/embed').meta.frameFlag).toBe(true);
    expect(router.resolve('/embed').matched.at(-1)?.components?.default).toBeTypeOf('function');
    expect(router.hasRoute('revoked')).toBe(false);
    expect(router.resolve('/not-registered').name).toBe('404');
    buildRoutes([]);
    expect(router.hasRoute('missing-0')).toBe(false);
  });

  it('跨标签存储变化时卸载旧动态路由、清空标签与页面缓存，但不删除新令牌', async () => {
    const store = useUserStore();
    const stamp1 = rotateLoginStamp();
    storage.set(localKey.USER_TOKEN, 'tab-a-token');
    store.setUserLoginInfo(
      createLoginPayload({
        token: 'tab-a-token',
        menuList: [
          createMenu({
            id: '90071992547409988',
            parentId: '0',
            menuName: '用户管理',
            menuType: MENU_TYPE_ENUM.MENU.value,
            path: '/system/user-isolated',
            component: '/system/user/index.vue',
          }),
          createMenu({
            id: '90071992547409989',
            parentId: '0',
            menuName: '目录不注册路由',
            menuType: MENU_TYPE_ENUM.CATALOG.value,
            path: '/system/catalog-only',
          }),
        ],
      }),
      { loginStamp: stamp1, newLogin: true }
    );
    buildRoutes();
    expect(router.hasRoute('90071992547409988')).toBe(true);
    expect(router.hasRoute('90071992547409989')).toBe(false);

    store.setTagNav(users, home);
    store.pushKeepAliveIncludes(users.name);
    const genBefore = store.sessionGeneration;

    // 另一标签换账号登录（或同令牌重登）写入新标记
    const stamp2 = rotateLoginStamp();
    storage.set(localKey.USER_TOKEN, 'tab-b-token');
    handleCrossTabStorageChange(localKey.LOGIN_STAMP);

    expect(router.hasRoute('90071992547409988')).toBe(false);
    expect(store.getToken).toBe('');
    expect(store.tagNav).toEqual([]);
    expect(store.keepAliveIncludes).toEqual([]);
    expect(store.sessionGeneration).toBe(genBefore + 1);
    expect(storage.get(localKey.USER_TOKEN)).toBe('tab-b-token');
    expect(getCurrentLoginStamp()).toBe(stamp2);

    // 未绑定当前新会话的旧标签尝试访问首页时，守卫重定向到登录页且不删共享新令牌
    await router.push('/home');
    expect(router.currentRoute.value.path).toBe('/login');
    expect(storage.get(localKey.USER_TOKEN)).toBe('tab-b-token');
    expect(getCurrentLoginStamp()).toBe(stamp2);
  });
});
