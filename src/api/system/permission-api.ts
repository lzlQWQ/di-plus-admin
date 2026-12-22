/*
 * 角色字段权限与用户个人授权接口
 *
 * @author lzl
 * @date 2026-12-21
 */
import type { ResponseModel } from '/@/api/base-model/response-model';
import type {
  RoleFieldPermissionUpdateDTO,
  RoleFieldPermissionVO,
  UserDirectPermissionResult,
  UserDirectPermissionUpdateDTO,
  UserDirectPermissionVO,
} from '/@/api/system/permission-model';
import { getRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';

export const permissionApi = {
  /** 查询角色字段权限配置（含业务目录与该角色勾选值）。 */
  queryRoleFields: (roleId: Id): Promise<ResponseModel<RoleFieldPermissionVO>> => {
    return getRequest('/admin/role/field-permissions', { roleId }) as unknown as Promise<ResponseModel<RoleFieldPermissionVO>>;
  },
  /** 保存角色字段权限变更，返回保存后的最新配置。 */
  updateRoleFields: (body: RoleFieldPermissionUpdateDTO): Promise<ResponseModel<RoleFieldPermissionVO>> => {
    return putRequest('/admin/role/field-permissions', body) as unknown as Promise<ResponseModel<RoleFieldPermissionVO>>;
  },
  /** 查询用户个人授权及只读有效权限集合（含三类目录）。 */
  queryDirect: (userId: Id): Promise<ResponseModel<UserDirectPermissionVO>> => {
    return getRequest('/admin/user/direct-permissions', { userId }) as unknown as Promise<ResponseModel<UserDirectPermissionVO>>;
  },
  /** 保存用户个人授权按项变更，返回重算后的个人与有效权限集合。 */
  updateDirect: (body: UserDirectPermissionUpdateDTO): Promise<ResponseModel<UserDirectPermissionResult>> => {
    return putRequest('/admin/user/direct-permissions', body) as unknown as Promise<ResponseModel<UserDirectPermissionResult>>;
  },
};
