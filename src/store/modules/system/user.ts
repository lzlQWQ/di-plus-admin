/*
 * 登录用户
 *
 * @author lzl
 * @date 2026-08-19
 */
import { defineStore } from 'pinia';
import type { LocationQueryRaw, RouteLocationRaw } from 'vue-router';
import localKey from '/@/constants/local-storage-key-const';
import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
import { advanceSession } from '/@/lib/session-response';
import { messageApi } from '/@/api/support/message-api';
import { errorReporter } from '/@/lib/error-reporter';
import { localRead, localSave, localRemove } from '/@/utils/local-util';
import { ROOT_ID, type Id } from '/@/types/id';
import type { LoginResultInput, LoginResultVo, MenuVo, MenuVoInput, UserTagNav } from '/@/types/user';

interface ParentMenuBreadcrumbItem {
  name: Id;
  title: string;
}

interface TagRouteLike {
  name?: string | symbol | null;
  query?: Record<string, unknown>;
  meta?: {
    title?: unknown;
    icon?: unknown;
    [key: string]: unknown;
  };
}

interface RouterLike {
  push: (to: RouteLocationRaw) => unknown;
}

function toMenuName(name: string | symbol | null | undefined): string {
  if (typeof name === 'string') return name;
  if (typeof name === 'symbol') return String(name);
  return '';
}

export const useUserStore = defineStore({
  id: 'userStore',
  state: () => ({
    token: '',
    id: '' as Id,
    avatar: '',
    username: '',
    realName: '',
    phone: '',
    departmentId: undefined as Id | undefined,
    departmentName: '',
    needUpdatePwdFlag: false,
    administratorFlag: false,
    lastLoginIp: '',
    lastLoginIpRegion: '',
    lastLoginUserAgent: '',
    lastLoginTime: '',
    menuTree: [] as MenuVo[],
    menuRouterList: [] as MenuVo[],
    menuRouterInitFlag: false,
    menuParentIdListMap: new Map<Id, ParentMenuBreadcrumbItem[]>(),
    pointsList: [] as MenuVo[],
    tagNav: null as UserTagNav[] | null,
    keepAliveIncludes: [] as string[],
    unreadMessageCount: 0,
    toBeDoneCount: 0,
  }),
  getters: {
    getToken(state): string {
      if (state.token) {
        return state.token;
      }
      return localRead(localKey.USER_TOKEN);
    },
    getNeedUpdatePwdFlag(state): boolean {
      return state.needUpdatePwdFlag;
    },
    getMenuRouterInitFlag(state): boolean {
      return state.menuRouterInitFlag;
    },
    getMenuTree(state): MenuVo[] {
      return state.menuTree;
    },
    getMenuRouterList(state): MenuVo[] {
      return state.menuRouterList;
    },
    getMenuParentIdListMap(state): Map<Id, ParentMenuBreadcrumbItem[]> {
      return state.menuParentIdListMap;
    },
    getPointList(state): MenuVo[] {
      return state.pointsList;
    },
    getTagNav(state): UserTagNav[] {
      if (state.tagNav === null) {
        const localTagNav = localRead(localKey.USER_TAG_NAV) || '';
        state.tagNav = localTagNav ? (JSON.parse(localTagNav) as UserTagNav[]) : [];
      }
      const tagNavList = (state.tagNav || []).map((item) => ({ ...item }));
      tagNavList.unshift({ menuName: HOME_PAGE_NAME, menuTitle: '首页', menuQuery: {} });
      return tagNavList;
    },
  },
  actions: {
    logout() {
      advanceSession();
      this.$reset();
      this.tagNav = [];
      localRemove(localKey.USER_TOKEN);
      localRemove(localKey.USER_POINTS);
      localRemove(localKey.USER_TAG_NAV);
      localRemove(localKey.APP_CONFIG);
      localRemove(localKey.HOME_QUICK_ENTRY);
      localRemove(localKey.NOTICE_READ);
      localRemove(localKey.TO_BE_DONE);
    },
    hasPermission(permission: string): boolean {
      return this.administratorFlag || this.getPointList.some((point) => point.webPerms === permission);
    },
    async queryUnreadMessageCount() {
      try {
        const token = this.getToken;
        const result = await messageApi.queryUnreadCount();
        if (this.getToken === token) this.unreadMessageCount = result.data;
      } catch (e) {
        errorReporter.captureError(e);
      }
    },
    async queryToBeDoneList() {
      try {
        const localToBeDoneList = localRead(localKey.TO_BE_DONE);
        if (localToBeDoneList) {
          const parsed = JSON.parse(localToBeDoneList) as { doneFlag?: boolean }[];
          this.toBeDoneCount = parsed.filter((e) => !e.doneFlag).length;
        }
      } catch (err) {
        errorReporter.captureError(err);
      }
    },
    setUserLoginInfo(data: LoginResultInput) {
      if (this.token !== data.token) advanceSession();
      const loginInfo = normalizeLoginResult(data);
      this.token = loginInfo.token;
      this.id = loginInfo.id;
      this.avatar = loginInfo.avatar;
      this.username = loginInfo.username;
      this.realName = loginInfo.realName;
      this.phone = loginInfo.phone;
      this.departmentId = loginInfo.departmentId;
      this.departmentName = loginInfo.departmentName || '';
      this.needUpdatePwdFlag = loginInfo.needUpdatePwdFlag;
      this.administratorFlag = loginInfo.administratorFlag;
      this.lastLoginIp = loginInfo.lastLoginIp;
      this.lastLoginIpRegion = loginInfo.lastLoginIpRegion;
      this.lastLoginUserAgent = loginInfo.lastLoginUserAgent;
      this.lastLoginTime = loginInfo.lastLoginTime;

      this.menuTree = buildMenuTree(loginInfo.menuList);
      this.menuRouterList = loginInfo.menuList.filter((e) => e.path || e.frameUrl);
      this.menuParentIdListMap = buildMenuParentIdListMap(this.menuTree);
      this.pointsList = loginInfo.menuList.filter(
        (menu) => menu.menuType === MENU_TYPE_ENUM.POINTS.value && menu.visibleFlag && !menu.disabledFlag
      );

      if (this.hasPermission('support:message:query')) this.queryUnreadMessageCount();
      this.queryToBeDoneList();
    },
    setToken(token: string) {
      if (this.token !== token) advanceSession();
      this.token = token;
    },
    setTagNav(route: TagRouteLike, from: TagRouteLike) {
      if (this.tagNav === null) {
        const localTagNav = localRead(localKey.USER_TAG_NAV) || '';
        this.tagNav = localTagNav ? (JSON.parse(localTagNav) as UserTagNav[]) : [];
      }
      const name = toMenuName(route.name);
      if (!name || name === HOME_PAGE_NAME || name === '403' || name === '404') {
        return;
      }
      const fromMenuName = toMenuName(from.name) || undefined;
      const findTag = (this.tagNav || []).find((e) => e.menuName === name);
      if (findTag) {
        findTag.fromMenuName = fromMenuName;
        findTag.fromMenuQuery = from.query;
        findTag.menuQuery = route.query || {};
      } else {
        this.tagNav.push({
          menuName: name,
          menuTitle: typeof route.meta?.title === 'string' ? route.meta.title : '',
          menuQuery: route.query || {},
          menuIcon: typeof route.meta?.icon === 'string' ? route.meta.icon : undefined,
          fromMenuName,
          fromMenuQuery: from.query,
        });
      }
      localSave(localKey.USER_TAG_NAV, JSON.stringify(this.tagNav));
    },
    closeTagNav(menuName: string | symbol | null | undefined, closeAll: boolean) {
      const targetName = toMenuName(menuName);
      if (!this.getTagNav.length) return;
      if (closeAll && !targetName) {
        this.tagNav = [];
        this.clearKeepAliveIncludes();
      } else {
        const findIndex = (this.tagNav || []).findIndex((e) => e.menuName === targetName);
        if (closeAll) {
          if (findIndex === -1) {
            this.tagNav = [];
            this.clearKeepAliveIncludes();
          } else {
            const tagNavElement = (this.tagNav || [])[findIndex];
            this.tagNav = [tagNavElement];
            this.clearKeepAliveIncludes(tagNavElement.menuName);
          }
        } else {
          if (findIndex !== -1) {
            (this.tagNav || []).splice(findIndex, 1);
          }
          this.deleteKeepAliveIncludes(targetName);
        }
      }
      localSave(localKey.USER_TAG_NAV, JSON.stringify(this.tagNav));
    },
    closePage(route: TagRouteLike, router: RouterLike, path?: string) {
      if (!this.getTagNav || !this.getTagNav.length) return;
      const currentName = toMenuName(route.name);
      if (path) {
        router.push({ path });
      } else {
        const index = this.getTagNav.findIndex((e) => e.menuName === currentName);
        if (index === -1) {
          router.push({ name: HOME_PAGE_NAME });
        } else {
          const tagNav = this.getTagNav[index];
          if (tagNav.fromMenuName && this.getTagNav.some((e) => e.menuName === tagNav.fromMenuName)) {
            router.push({
              name: tagNav.fromMenuName,
              query: tagNav.fromMenuQuery as LocationQueryRaw | undefined,
            });
          } else {
            const leftTagNav = this.getTagNav[index - 1];
            router.push({
              name: leftTagNav.menuName,
              query: leftTagNav.menuQuery as LocationQueryRaw | undefined,
            });
          }
        }
      }
      this.closeTagNav(currentName, false);
    },
    pushKeepAliveIncludes(val?: string) {
      if (!val) {
        return;
      }
      if (!this.keepAliveIncludes) {
        this.keepAliveIncludes = [];
      }
      if (this.keepAliveIncludes.length < 30) {
        const number = this.keepAliveIncludes.findIndex((e) => e === val);
        if (number === -1) {
          this.keepAliveIncludes.push(val);
        }
      }
    },
    deleteKeepAliveIncludes(val?: string) {
      if (!this.keepAliveIncludes || !val) {
        return;
      }
      const number = this.keepAliveIncludes.findIndex((e) => e === val);
      if (number !== -1) {
        this.keepAliveIncludes.splice(number, 1);
      }
    },
    clearKeepAliveIncludes(val?: string) {
      if (!val || !this.keepAliveIncludes.includes(val)) {
        this.keepAliveIncludes = [];
        return;
      }
      this.keepAliveIncludes = [val];
    },
  },
});

/** 构建菜单父级集合 */
function buildMenuParentIdListMap(menuTree: MenuVo[]): Map<Id, ParentMenuBreadcrumbItem[]> {
  const menuParentIdListMap = new Map<Id, ParentMenuBreadcrumbItem[]>();
  recursiveBuildMenuParentIdListMap(menuTree, [], menuParentIdListMap);
  return menuParentIdListMap;
}

function recursiveBuildMenuParentIdListMap(
  menuList: MenuVo[],
  parentMenuList: ParentMenuBreadcrumbItem[],
  menuParentIdListMap: Map<Id, ParentMenuBreadcrumbItem[]>
) {
  for (const e of menuList) {
    if (e.parentId === ROOT_ID) {
      parentMenuList = [];
    }
    const menuIdStr = e.id;
    const cloneParentMenuList = parentMenuList.map((item) => ({ ...item }));
    if (e.children && e.children.length > 0 && e.menuName) {
      cloneParentMenuList.push({ name: menuIdStr, title: e.menuName });
      recursiveBuildMenuParentIdListMap(e.children, cloneParentMenuList, menuParentIdListMap);
    } else {
      menuParentIdListMap.set(menuIdStr, cloneParentMenuList);
    }
  }
}

/** 构建菜单树 */
function buildMenuTree(menuList: MenuVo[]): MenuVo[] {
  const catalogAndMenuList = menuList.filter(
    (menu) => menu.menuType !== MENU_TYPE_ENUM.POINTS.value && menu.visibleFlag && !menu.disabledFlag
  );
  const topCatalogList = catalogAndMenuList.filter((menu) => menu.parentId === ROOT_ID);
  for (const topCatalog of topCatalogList) {
    buildMenuChildren(topCatalog, catalogAndMenuList);
  }
  return topCatalogList;
}

function buildMenuChildren(menu: MenuVo, allMenuList: MenuVo[]) {
  const children = allMenuList.filter((e) => e.parentId === menu.id);
  if (children.length === 0) {
    return;
  }
  menu.children = children;
  for (const item of children) {
    buildMenuChildren(item, allMenuList);
  }
}

function normalizeLoginResult(data: LoginResultInput): LoginResultVo {
  return {
    ...data,
    id: data.id,
    menuList: data.menuList.map(normalizeMenu),
  };
}

function normalizeMenu(menu: MenuVoInput): MenuVo {
  return {
    ...menu,
    id: menu.id,
    parentId: menu.parentId,
    children: menu.children?.map(normalizeMenu),
  };
}
