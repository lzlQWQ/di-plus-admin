import type { Id } from '/@/types/id';

export interface MenuVo {
  id: Id;
  parentId: Id;
  menuNo: string;
  menuName: string;
  menuType: string | number;
  visibleFlag: boolean;
  disabledFlag: boolean;
  path?: string;
  frameUrl?: string;
  component?: string;
  icon?: string;
  cacheFlag?: boolean;
  frameFlag?: boolean;
  webPerms?: string;
  children?: MenuVo[];
  [key: string]: unknown;
}

export type MenuVoInput = MenuVo;

export interface FieldPermission {
  resourceCode: string;
  fieldCode: string;
  canView: boolean;
  canEdit: boolean;
}

export interface LoginResultInput {
  permissionVersion?: string;
  token: string;
  departmentId?: Id;
  departmentName?: string;
  id: Id;
  avatar: string;
  username: string;
  realName: string;
  phone: string;
  needUpdatePwdFlag: boolean;
  administratorFlag: boolean;
  lastLoginIp: string;
  lastLoginIpRegion: string;
  lastLoginUserAgent: string;
  lastLoginTime: string;
  menuList: MenuVo[];
  fieldPermissions?: FieldPermission[];
  [key: string]: unknown;
}

export interface LoginResultVo extends LoginResultInput {
  fieldPermissions: FieldPermission[];
}

export interface UserTagNav {
  menuName: string;
  menuTitle: string;
  menuQuery: import('vue-router').LocationQueryRaw;
  menuIcon?: string;
  fromMenuName?: string;
  fromMenuQuery?: import('vue-router').LocationQueryRaw;
}

export interface UserState {
  token: string;
  id: Id;
  departmentId: Id | undefined;
  departmentName: string;
  menuTree: MenuVo[];
  menuRouterList: MenuVo[];
  tagNav: UserTagNav[] | null;
  keepAliveIncludes: string[];
}
