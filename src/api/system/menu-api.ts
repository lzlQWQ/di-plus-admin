/* * 菜单 * * @author lzl * @date 2026-08-19 */ import { getRequest, postRequest, putRequest, deleteRequest } from '/@/lib/axios';
import { toIdList, type Id, type IdListInput } from '/@/types/id';
export interface MenuPosition {
  id: Id;
  parentId: Id;
  targetParentId: Id;
  sort: number | null;
}

export const menuApi = {
  updateLayout: (items: MenuPosition[]) => putRequest('/admin/menu/layout', { items }),
  /** 仅更新菜单启用状态。 */
  updateStatus: (id: Id, status: number) => putRequest('/admin/menu/status', { id, status }),
  /**   * 添加菜单   */ create: (param: object) => {
    return postRequest('/admin/menu', param);
  },
  /**   * 更新菜单   */ update: (param: object) => {
    return putRequest('/admin/menu', param);
  },
  /**   * 批量删除菜单   */ batchDelete: (idList: IdListInput) => {
    return deleteRequest('/admin/menu', toIdList(idList));
  },
  /**   * 查询所有菜单列表   */ queryList: () => {
    return getRequest('/admin/menu/list');
  },
  /**   * 查询菜单树   */ queryTree: (onlyMenu: boolean) => {
    return getRequest('/admin/menu/tree', { onlyMenu });
  },
  /**   * 获取所有请求路径   */ queryAuthUrls: () => {
    return getRequest('/admin/menu/url');
  },
};
