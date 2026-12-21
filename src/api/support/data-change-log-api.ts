import { getDownload, getRequest } from '/@/lib/axios';
import { toId, type IdInput } from '/@/types/id';

export const dataChangeLogApi = {
  /** 分页查询统一数据变更日志。 */
  queryPage: (param: Record<string, unknown>) => {
    return getRequest('/admin/support/dataChangeLog/page', param);
  },
  /** 查询单条数据变更日志详情。 */
  queryDetail: (id: IdInput) => {
    return getRequest(`/admin/support/dataChangeLog/${toId(id)}`);
  },
  /** 导出数据变更日志，导出权限和数量限制由服务端执行。 */
  exportExcel: (param: Record<string, unknown>) => {
    return getDownload('/admin/support/dataChangeLog/exports', param);
  },
};
