import { getDownload, getRequest } from '/@/lib/axios';
import { toId, type IdInput } from '/@/types/id';

export const loginLogApi = {
  queryPage: (param: Record<string, unknown>) => {
    return getRequest('/admin/support/loginLog/page', param);
  },
  queryLoginPage: (param: Record<string, unknown>) => {
    return getRequest('/admin/support/loginLog/current/page', param);
  },
  queryDetail: (id: IdInput) => getRequest(`/admin/support/loginLog/${toId(id)}`),
  exportExcel: (param: Record<string, unknown>) => getDownload('/admin/support/loginLog/exports', param),
};
