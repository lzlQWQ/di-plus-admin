/*
 * 角色菜单
 *
 * @author lzl
 * @date 2026-08-19
 */
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { RoleMenuTreeVO } from '/@/api/system/permission-model';
import { getRequest, putRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';

export const roleMenuApi = {
  /** 获取角色关联菜单权限 */
  querySelected: (id: IdInput): Promise<ResponseModel<RoleMenuTreeVO>> => {
    return getRequest(`/admin/role/menu/${toId(id)}`) as unknown as Promise<ResponseModel<RoleMenuTreeVO>>;
  },
  /** 更新角色权限（整栏替换，须传打开时的原值） */
  update: (data: { roleId: Id; beforeMenuIdList: Id[]; menuIdList: Id[] }): Promise<ResponseModel<null>> => {
    return putRequest('/admin/role/menu', data) as unknown as Promise<ResponseModel<null>>;
  },
};
