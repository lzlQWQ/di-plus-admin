/* * 路由 * * @author lzl * @date 2026-08-19 */ import nProgress from 'nprogress';
import 'nprogress/nprogress.css';
import { nextTick } from 'vue';
import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router';
import { routerArray } from './routers';
import { PAGE_PATH_404, PAGE_PATH_LOGIN, HOME_PAGE_PATH } from '/@/constants/common-const';
import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
import AdminLayout from '../layout/index.vue';
import UnavailablePage from '/@/views/system/40X/unavailable.vue';
import { useUserStore } from '/@/store/modules/system/user';
import { localRead } from '/@/utils/local-util';
import _ from 'lodash';
import LocalStorageKeyConst from '/@/constants/local-storage-key-const';
import { getCurrentLoginStamp } from '/@/lib/session-response';
import { toId, type Id } from '/@/types/id';
import type { MenuVoInput } from '/@/types/user';
export const router = createRouter({
  history: createWebHashHistory(),
  routes: routerArray,
  strict: true,
  scrollBehavior: () => ({ left: 0, top: 0 }),
}); // ----------------------- 路由加载前 -----------------------
router.beforeEach(
async (to, from, next) => {
  // 进度条开启
  nProgress.start(); // 公共页面，任何时候都可以跳转
  if (to.path === PAGE_PATH_404) {
    next();
    return;
  } // 验证本标签绑定会话与共享存储一致性
  const sharedToken = localRead(LocalStorageKeyConst.USER_TOKEN);
  const sharedStamp = getCurrentLoginStamp();
  const userStore = useUserStore();
  if (!sharedToken || !userStore.hasBoundSession(sharedToken, sharedStamp)) {
    clearDynamicRoutes();
    if (userStore.getToken) {
      userStore.clearLocalSession();
    }
    if (to.path === PAGE_PATH_LOGIN) {
      next();
    } else {
      next({ path: PAGE_PATH_LOGIN });
    }
    return;
  } // 登录页，则跳转到首页
  if (to.path === PAGE_PATH_LOGIN) {
    next({ path: HOME_PAGE_PATH });
    return;
  } // 首页展示当前账号已授权入口。
  if (to.path === HOME_PAGE_PATH) {
    next();
    return;
  } // 下载路由对应的 页面组件，并修改组件的Name，如果修改过，则不需要修改
  const routeId = typeof to.name === 'string' ? toId(to.name) : undefined;
  const toRouterInfo = routeId ? routerMap.get(routeId) : undefined;
  if (toRouterInfo && _.isFunction(toRouterInfo.component) && toRouterInfo.meta.renameComponentFlag === false) {
    // 因为组件component 为 lazy load是个方法，所以可以直接执行component()方法
    toRouterInfo.component().then((val: { default: { name?: string } }) => {
      // 修改组件的name
      if (typeof to.meta.componentName === 'string') val.default.name = to.meta.componentName; // 记录已经修改过 组件的name
      toRouterInfo.meta.renameComponentFlag = true;
    });
  } // 设置tagNav
  useUserStore().setTagNav(to, from); // 设置keepAlive
  if (to.meta.keepAlive) {
    nextTick(() => {
      if (typeof to.meta.componentName === 'string') useUserStore().pushKeepAliveIncludes(to.meta.componentName);
    });
  }
  next();
}); // ----------------------- 路由加载后 -----------------------
router.afterEach(() => {
  nProgress.done();
}); // ----------------------- 构建router对象 -----------------------
const routerMap = new Map<Id, any>();
let removeDynamicRoutes: (() => void) | undefined;

export function clearDynamicRoutes() {
  removeDynamicRoutes?.();
  removeDynamicRoutes = undefined;
  routerMap.clear();
}

export function buildRoutes(menuRouterList?: MenuVoInput[]) {
  clearDynamicRoutes();
  const rawMenuList = menuRouterList ? menuRouterList : useUserStore().getMenuRouterList || [];
  const seenIds = new Set<Id>();
  const routerList: RouteRecordRaw[] = [];
  const modules = import.meta.glob('../views/**/**.vue');

  for (const e of rawMenuList) {
    if (!e || !e.id || seenIds.has(e.id)) {
      continue;
    }
    if (Number(e.menuType) !== MENU_TYPE_ENUM.MENU.value) {
      continue;
    }
    if (!e.path || e.disabledFlag || e.deletedFlag === true) {
      continue;
    }
    seenIds.add(e.id);
    const menuId = e.id;
    const componentPath = e.component && e.component.startsWith('/') ? e.component : '/' + e.component;
    const relativePath = `../views${componentPath}`;
    // 菜单可能先于页面发布。只为已授权且本版本缺组件的页面提供说明，保留原路由及外链处理。
    const page = Object.hasOwn(modules, relativePath) ? modules[relativePath] : undefined;
    const component = e.frameFlag ? () => import('../components/framework/iframe/iframe-index.vue') : page;
    const route: RouteRecordRaw = {
      path: e.path.startsWith('/') ? e.path : `/${e.path}`,
      name: menuId,
      meta: {
        id: menuId,
        componentName: menuId,
        title: e.menuName,
        icon: e.icon,
        hideInMenu: !e.visibleFlag,
        keepAlive: component ? e.cacheFlag : false,
        frameFlag: e.frameFlag,
        frameUrl: e.frameUrl,
        renameComponentFlag: false,
      },
      component: component ?? UnavailablePage,
    };
    routerList.push(route);
    routerMap.set(menuId, route);
  }
  if (routerList.length > 0) {
    removeDynamicRoutes = router.addRoute({ path: '/', meta: {}, component: AdminLayout, children: routerList });
  }
}

export function handleCrossTabStorageChange(key: string | null) {
  if (key !== null && key !== LocalStorageKeyConst.USER_TOKEN && key !== LocalStorageKeyConst.LOGIN_STAMP) {
    return;
  }
  const userStore = useUserStore();
  if (!userStore.getToken) {
    return;
  }
  const sharedToken = localRead(LocalStorageKeyConst.USER_TOKEN);
  const sharedStamp = getCurrentLoginStamp();
  if (userStore.hasBoundSession(sharedToken, sharedStamp)) {
    return;
  }
  clearDynamicRoutes();
  userStore.clearLocalSession();
  if (router.currentRoute.value.path !== PAGE_PATH_LOGIN) {
    void router.replace(PAGE_PATH_LOGIN);
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    handleCrossTabStorageChange(event.key);
  });
}
