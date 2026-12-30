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
import {
  advanceSession,
  bindTabSession,
  captureSession,
  closeSessionCleanupDialog,
  getCurrentLoginStamp,
  getSessionGeneration,
  isCurrentSession,
  markSessionCleanupExpired,
  unbindTabSession,
  type SessionSnapshot,
} from '/@/lib/session-response';
import { messageApi } from '/@/api/support/message-api';
import { errorReporter } from '/@/lib/error-reporter';
import { localRead, localSave, localRemove } from '/@/utils/local-util';
import { ROOT_ID, type Id } from '/@/types/id';
import type { FieldPermission, LoginResultInput, LoginResultVo, MenuVo, MenuVoInput, UserTagNav } from '/@/types/user';

interface ParentMenuBreadcrumbItem {
  name: Id;
  title: string;
}

interface TagRouteLike {
  name?: string | symbol | null;
  query?: LocationQueryRaw;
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
    loginStamp: '',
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
    fieldPermissions: [] as FieldPermission[],
    fieldPermissionMap: new Map<string, FieldPermission>(),
    permissionsReady: false,
    permissionVersion: '',
    permissionRefreshing: false,
    tagNav: null as UserTagNav[] | null,
    keepAliveIncludes: [] as string[],
    unreadMessageCount: 0,
    toBeDoneCount: 0,
  }),
  getters: {
    getToken(state): string {
      return state.token;
    },
    sessionGeneration(): number {
      return getSessionGeneration();
    },
    // 一个权限版本只建立一份索引。无可见扩展时，引用浏览框无需逐个向档案请求空列。
    dynamicResources(state): ReadonlySet<string> {
      const resources = new Set<string>();
      for (const grant of state.fieldPermissionMap.values()) {
        if (grant.canView && grant.fieldCode.startsWith('ext_')) resources.add(grant.resourceCode);
      }
      return resources;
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
    clearLocalSession(options?: { preserveCleanupNotice?: boolean }) {
      unbindTabSession();
      advanceSession();
      if (options?.preserveCleanupNotice) {
        markSessionCleanupExpired();
      } else {
        closeSessionCleanupDialog();
      }
      this.$reset();
      this.tagNav = [];
      this.keepAliveIncludes = [];
    },
    logout(expectedSnapshot?: SessionSnapshot, options?: { preserveCleanupNotice?: boolean }) {
      const sharedToken = localRead(localKey.USER_TOKEN) || '';
      const sharedStamp = getCurrentLoginStamp();
      const expectedToken = expectedSnapshot ? expectedSnapshot.token : this.token;
      const expectedStamp = expectedSnapshot ? expectedSnapshot.loginStamp : this.loginStamp;
      const ownsSharedSession = expectedToken
        ? sharedToken === expectedToken && sharedStamp === expectedStamp
        : !sharedToken;

      this.clearLocalSession(options);

      if (ownsSharedSession) {
        localRemove(localKey.USER_TOKEN);
        localRemove(localKey.LOGIN_STAMP);
        localRemove(localKey.USER_POINTS);
        localRemove(localKey.USER_TAG_NAV);
        localRemove(localKey.HOME_QUICK_ENTRY);
        localRemove(localKey.NOTICE_READ);
        localRemove(localKey.TO_BE_DONE);
      }
    },
    hasBoundSession(token: string, loginStamp: string): boolean {
      return Boolean(this.token) && this.token === token && this.loginStamp === loginStamp;
    },
    hasPermission(permission: string): boolean {
      return this.administratorFlag || this.getPointList.some((point) => point.webPerms === permission);
    },
    canViewField(resourceCode: string, fieldCode: string): boolean {
      if (!this.permissionsReady) return false;
      return Boolean(this.fieldPermissionMap.get(fieldPermissionKey(resourceCode, fieldCode))?.canView);
    },
    canEditField(resourceCode: string, fieldCode: string): boolean {
      if (!this.permissionsReady) return false;
      const grant = this.fieldPermissionMap.get(fieldPermissionKey(resourceCode, fieldCode));
      return Boolean(grant?.canView && grant?.canEdit);
    },
    // 发布只核对授权目录中的扩展字段。保留 Map 身份，避免普通布局变化触发整页撤权和草稿重置。
    applyPublishedFields(sources: readonly string[], data: LoginResultInput, session: SessionSnapshot, version: string): boolean {
      if (!this.permissionsReady || this.permissionRefreshing || !version || version !== this.permissionVersion ||
          !session.token || !isCurrentSession(session) || !this.hasBoundSession(session.token, session.loginStamp) ||
          !this.id || data?.id !== this.id || data.token !== session.token || data.permissionVersion !== version ||
          data.administratorFlag !== this.administratorFlag || !Array.isArray(data.fieldPermissions)) return false;
      const owned = new Set(sources);
      const targeted = (grant: FieldPermission) => owned.has(grant.resourceCode) && /^ext_[a-zA-Z0-9_]+$/.test(grant.fieldCode);
      const fields: FieldPermission[] = [];
      for (const grant of data.fieldPermissions) {
        if (!grant || typeof grant.fieldCode !== 'string' || typeof grant.resourceCode !== 'string') return false;
        if (!targeted(grant)) continue;
        if (typeof grant.canView !== 'boolean' || typeof grant.canEdit !== 'boolean') return false;
        fields.push(grant);
      }
      const next = normalizeFieldPermissions(fields).map;
      const current = this.fieldPermissionMap;
      let changed = false;
      for (const [key, previous] of current) {
        if (targeted(previous) && !next.get(key)?.canView) {
          current.delete(key);
          changed = true;
        }
      }
      for (const [key, grant] of next) {
        const previous = current.get(key);
        if (!grant.canView) continue;
        // 普通账号的新增授权走原有权限换代流程，目录发布只能收窄该代已有权限。
        if (!this.administratorFlag) {
          if (!previous?.canView) continue;
          grant.canEdit = grant.canEdit && previous.canEdit;
        }
        if (previous?.canView && previous.canEdit === grant.canEdit) continue;
        current.set(key, grant);
        changed = true;
      }
      if (changed) this.fieldPermissions = Array.from(current.values());
      return true;
    },
    async queryUnreadMessageCount() {
      const snapshot = captureSession();
      try {
        const result = await messageApi.queryUnreadCount();
        if (isCurrentSession(snapshot)) this.unreadMessageCount = result.data;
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
    setUserLoginInfo(data: LoginResultInput, options?: { loginStamp?: string; newLogin?: boolean }) {
      const targetStamp = options?.loginStamp !== undefined
        ? options.loginStamp
        : this.token === data.token
          ? this.loginStamp
          : getCurrentLoginStamp();
      const sessionChanged = Boolean(options?.newLogin) || this.token !== data.token || this.loginStamp !== targetStamp;
      if (sessionChanged) {
        advanceSession();
        closeSessionCleanupDialog();
        this.tagNav = [];
        this.keepAliveIncludes = [];
        this.unreadMessageCount = 0;
        this.toBeDoneCount = 0;
        if (options?.newLogin) {
          localRemove(localKey.USER_TAG_NAV);
        }
      }

      const { loginInfo, permissionsReady, fieldPermissionMap } = normalizeLoginResult(data);
      // 普通资料回读不能抢先确认新版本，须待路由与页面也更新后才能完成同步。
      if (sessionChanged || !this.permissionVersion) this.permissionVersion = loginInfo.permissionVersion || '';
      if (sessionChanged) this.permissionRefreshing = false;
      this.token = loginInfo.token;
      this.loginStamp = targetStamp;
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

      this.fieldPermissions = loginInfo.fieldPermissions;
      this.fieldPermissionMap = fieldPermissionMap;
      this.permissionsReady = permissionsReady;

      this.menuTree = buildMenuTree(loginInfo.menuList);
      this.menuRouterList = loginInfo.menuList.filter(
        (menu) => Number(menu.menuType) === MENU_TYPE_ENUM.MENU.value && !menu.disabledFlag && !menu.deletedFlag && Boolean(menu.path || menu.frameUrl)
      );
      this.menuParentIdListMap = buildMenuParentIdListMap(this.menuTree);
      this.pointsList = deduplicatePoints(
        loginInfo.menuList.filter(
          (menu) => Number(menu.menuType) === MENU_TYPE_ENUM.POINTS.value && menu.visibleFlag && !menu.disabledFlag && !menu.deletedFlag
        )
      );

      bindTabSession(this.token, this.loginStamp);

      if (this.hasPermission('support:message:query')) this.queryUnreadMessageCount();
      this.queryToBeDoneList();
    },
    suspendPermissions() {
      // 使旧请求和对话框失效，但不改变共享令牌、登录时间戳或其他标签页的会话。
      this.permissionRefreshing = true;
      advanceSession();
      this.permissionsReady = false;
      this.administratorFlag = false;
      this.fieldPermissions = [];
      this.fieldPermissionMap.clear();
      this.pointsList = [];
      this.menuTree = [];
      this.menuParentIdListMap.clear();
      this.menuRouterList = [];
      this.keepAliveIncludes = [];
      this.unreadMessageCount = 0;
    },
    prunePermissionTabs(allowed: Set<string>) {
      // 首页为固定入口，不写入本地标签列表。
      this.tagNav = this.getTagNav.filter((tag) => tag.menuName !== HOME_PAGE_NAME && allowed.has(tag.menuName));
      localSave(localKey.USER_TAG_NAV, JSON.stringify(this.tagNav));
    },
    setToken(token: string, loginStamp?: string) {
      const targetStamp = loginStamp !== undefined ? loginStamp : this.token === token ? this.loginStamp : getCurrentLoginStamp();
      if (this.token !== token || this.loginStamp !== targetStamp) {
        advanceSession();
      }
      this.token = token;
      this.loginStamp = targetStamp;
      bindTabSession(this.token, this.loginStamp);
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
  const catalogAndMenuList = menuList
    .filter((menu) => Number(menu.menuType) !== MENU_TYPE_ENUM.POINTS.value && menu.visibleFlag && !menu.disabledFlag && !menu.deletedFlag)
    .map((menu) => ({ ...menu, children: undefined as MenuVo[] | undefined }));
  const topCatalogList = catalogAndMenuList.filter((menu) => menu.parentId === ROOT_ID);
  const visited = new Set<Id>();
  for (const topCatalog of topCatalogList) {
    visited.add(topCatalog.id);
    buildMenuChildren(topCatalog, catalogAndMenuList, visited);
  }
  return topCatalogList;
}

function buildMenuChildren(menu: MenuVo, allMenuList: MenuVo[], visited: Set<Id>) {
  const children = allMenuList.filter((e) => e.parentId === menu.id && !visited.has(e.id));
  if (children.length === 0) {
    return;
  }
  menu.children = children;
  for (const item of children) {
    visited.add(item.id);
    buildMenuChildren(item, allMenuList, visited);
  }
}

function fieldPermissionKey(resourceCode: string, fieldCode: string): string {
  return `${resourceCode}:${fieldCode}`;
}

function deduplicatePoints(points: MenuVo[]): MenuVo[] {
  const seenIds = new Set<Id>();
  const seenPerms = new Set<string>();
  const result: MenuVo[] = [];
  for (const point of points) {
    if (seenIds.has(point.id)) continue;
    const perm = point.webPerms?.trim();
    if (perm && seenPerms.has(perm)) continue;
    seenIds.add(point.id);
    if (perm) seenPerms.add(perm);
    result.push(point);
  }
  return result;
}

function normalizeFieldPermissions(list?: FieldPermission[]): {
  ready: boolean;
  items: FieldPermission[];
  map: Map<string, FieldPermission>;
} {
  if (!Array.isArray(list)) {
    return { ready: false, items: [], map: new Map() };
  }
  const map = new Map<string, FieldPermission>();
  for (const item of list) {
    if (!item || !item.resourceCode || !item.fieldCode) continue;
    const key = fieldPermissionKey(item.resourceCode, item.fieldCode);
    const prev = map.get(key);
    const canView = Boolean(prev?.canView || item.canView);
    const canEdit = canView && Boolean(prev?.canEdit || item.canEdit);
    map.set(key, {
      resourceCode: item.resourceCode,
      fieldCode: item.fieldCode,
      canView,
      canEdit,
    });
  }
  return { ready: true, items: Array.from(map.values()), map };
}

function normalizeLoginResult(data: LoginResultInput): {
  loginInfo: LoginResultVo;
  permissionsReady: boolean;
  fieldPermissionMap: Map<string, FieldPermission>;
} {
  const seenMenuIds = new Set<Id>();
  const normalizedMenus: MenuVo[] = [];
  for (const rawMenu of data.menuList || []) {
    if (!rawMenu || !rawMenu.id || seenMenuIds.has(rawMenu.id)) continue;
    if (rawMenu.disabledFlag || rawMenu.deletedFlag) continue;
    seenMenuIds.add(rawMenu.id);
    normalizedMenus.push(normalizeMenu(rawMenu));
  }
  const fieldResult = normalizeFieldPermissions(data.fieldPermissions);
  return {
    loginInfo: {
      ...data,
      id: data.id,
      menuList: normalizedMenus,
      fieldPermissions: fieldResult.items,
    },
    permissionsReady: fieldResult.ready,
    fieldPermissionMap: fieldResult.map,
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
