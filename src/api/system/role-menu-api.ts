/* * 角色菜单 * * @author lzl * @date 2026-08-19 */ import { getRequest, putRequest } from '/@/lib/axios';
import { toId, type IdInput } from '/@/types/id';
export const roleMenuApi = {
  /**   * 获取角色关联菜单权限   */ querySelected: (id: IdInput) => {
    return getRequest(`/admin/role/menu/${toId(id)}`);
  },
  /**   * 更新角色权限   */ update: (data) => {
    return putRequest('/admin/role/menu', data);
  },
};
