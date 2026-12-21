import { getDownload, getRequest } from '/@/lib/axios';
import { toId, type IdInput } from '/@/types/id';

export const operateLogApi = {
  queryPage: (param: Record<string, unknown>) => {
    return getRequest('/admin/support/operateLog/page', param);
  },
  queryDetail: (id: IdInput) => {
    return getRequest(`/admin/support/operateLog/${toId(id)}`);
  },
  queryLoginPage: (param: Record<string, unknown>) => {
    return getRequest('/admin/support/operateLog/current/page', param);
  },
  exportExcel: (param: Record<string, unknown>) => getDownload('/admin/support/operateLog/exports', param),
};
