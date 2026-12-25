/* * reload (内存热加载、钩子等) * * @author lzl
 * @date 2026-08-19
 */ import { getRequest, putRequest } from '/@/lib/axios';
export const reloadApi = {
  // 查询reload列表 @author lzl

  queryList: () => {
    return getRequest('/admin/support/reload');
  }, // 获取reload result @author lzl

  queryResult: (tag: string) => {
    return getRequest(`/admin/support/reload/result/${tag}`);
  }, // 执行reload @author lzl

  execute: (reloadForm: object) => {
    return putRequest('/admin/support/reload', reloadForm);
  },
};
