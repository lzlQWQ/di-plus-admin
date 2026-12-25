/* * 角色 * * @author lzl * @date 2026-08-19 */ import type { ResponseModel } from '/@/api/base-model/response-model';
import { getRequest, postRequest, putRequest, deleteRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';
/** 各业务数据范围配置。 */
export interface ScopeSelection {
  dataScopeType: number;
  viewType?: number;
  departmentIds: Id[];
  warehouseIds?: Id[];
  /** 仅用于展示原授权，不作为保存依据。 */
  invalidWarehouseIds?: Id[] | null;
}
export const roleApi = {
  /**   * 获取所有角色   */ queryAll: () => {
    return getRequest('/admin/role/list');
  },
  /**   * 添加角色   */ create: (data: object) => {
    return postRequest('/admin/role', data);
  },
  /**   * 更新角色   */ update: (data: object) => {
    return putRequest('/admin/role', data);
  },
  /**   * 删除角色   */ delete: (id: IdInput) => {
    return deleteRequest(`/admin/role/${toId(id)}`);
  },
  /**   * 批量设置某角色数据范围   */ updateScope: (data: {
    roleId: Id;
    beforeDataScopeItemList: ScopeSelection[];
    dataScopeItemList: ScopeSelection[];
  }): Promise<ResponseModel<null>> => {
    return putRequest('/admin/role/dataScope', data) as unknown as Promise<ResponseModel<null>>;
  },
  /**   * 获取当前系统所配置的所有数据范围   */ queryScopes: () => {
    return getRequest('/admin/dataScope/list');
  },
  /**   * 获取某角色所设置的数据范围   */ queryRoleScope: (id: IdInput) => {
    return getRequest(`/admin/role/dataScope/list/${toId(id)}`);
  },
  /**   * 获取角色成员-用户列表   */ queryUserPage: (params: object) => {
    return getRequest('/admin/role/user/page', params);
  },
  /**   * 从角色成员列表中移除用户   */ removeUser: (userId: IdInput, roleId: IdInput) => {
    return deleteRequest('/admin/role/user', { userId: toId(userId), roleId: toId(roleId) });
  },
  /**   * 从角色成员列表中批量移除用户   */ batchRemoveUsers: (data: object) => {
    return deleteRequest('/admin/role/user/batch', data);
  },
  /**   * 根据角色id获取角色用户列表(无分页)   */ queryUsers: (id: IdInput) => {
    return getRequest(`/admin/role/user/list/${toId(id)}`);
  },
  /**   * 角色成员列表中批量添加用户   */ batchAddUsers: (data: object) => {
    return postRequest('/admin/role/user/batch', data);
  },
};
