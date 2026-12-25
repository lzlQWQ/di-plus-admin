/** * 系统更新日志 api 封装 * * @author lzl * @date 2026-08-19 */ import { postRequest, getRequest, putRequest, deleteRequest } from '/@/lib/axios';
import { toId, toIdList, type IdInput, type IdListInput } from '/@/types/id';
export const changeLogApi = {
  /**   * 分页查询  @author lzl   */ queryPage: (param: object) => {
    return getRequest('/admin/support/changeLog/page', param);
  },
  /**   * 增加  @author lzl   */ add: (param: object) => {
    return postRequest('/admin/support/changeLog', param);
  },
  /**   * 修改  @author lzl   */ update: (param: object) => {
    return putRequest('/admin/support/changeLog', param);
  },
  /**   * 删除  @author lzl   */ delete: (id: IdInput) => {
    return deleteRequest(`/admin/support/changeLog/${toId(id)}`);
  },
  /**   * 批量删除  @author lzl   */ batchDelete: (idList: IdListInput) => {
    return deleteRequest('/admin/support/changeLog', toIdList(idList));
  },
};
