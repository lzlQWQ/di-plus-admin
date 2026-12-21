/** * 职务表 api 封装 * * @author lzl * @date 2026-08-19 */ import { postRequest, getRequest, putRequest, deleteRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PositionForm, PositionQuery } from '/@/api/system/position-model';
export const positionApi = {
  /**   * 分页查询  @author lzl   */ queryPage: (param: PositionQuery) => {
    return getRequest('/admin/position/page', param);
  },
  /**   * 增加  @author lzl   */ add: (param: PositionForm) => {
    return postRequest('/admin/position', param);
  },
  /**   * 修改  @author lzl   */ update: (param: PositionForm) => {
    return putRequest('/admin/position', param);
  },
  /**   * 删除  @author lzl   */ delete: (id: Id) => {
    return deleteRequest(`/admin/position/${id}`);
  },
  /**   * 批量删除  @author lzl   */ batchDelete: (idList: Id[]) => {
    return deleteRequest('/admin/position', idList);
  },
  /**   * 查询列表  @author lzl   */ queryList: () => {
    return getRequest('/admin/position/list');
  },
};
