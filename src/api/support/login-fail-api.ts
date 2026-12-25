/** * 登录锁定 api 封装 * * @author lzl * @date 2026-08-19 */ import { getRequest, deleteRequest } from '/@/lib/axios';
import { toIdList, type IdListInput } from '/@/types/id';
export const loginFailApi = {
  /**   * 分页查询  @author lzl   */ queryPage: (param: object) => {
    return getRequest('/admin/support/protect/loginFail/page', param);
  },
  /**   * 批量删除  @author lzl   */ batchDelete: (idList: IdListInput) => {
    return deleteRequest('/admin/support/protect/loginFail', toIdList(idList));
  },
};
