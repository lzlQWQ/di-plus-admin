import { getDownload, getRequest } from '/@/lib/axios';
import { toId, type IdInput } from '/@/types/id';

/** 统一错误日志只读接口。 */
export const errorLogApi = {
  queryPage: (param: Record<string, unknown>) => getRequest('/admin/support/errorLog/page', param),
  queryDetail: (id: IdInput) => getRequest(`/admin/support/errorLog/${toId(id)}`),
  exportExcel: (param: Record<string, unknown>) => getDownload('/admin/support/errorLog/exports', param),
};
