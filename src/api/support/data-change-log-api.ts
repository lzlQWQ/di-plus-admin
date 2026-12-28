import { getDownload, getRequest } from '/@/lib/axios';
import { toId, type Id, type IdInput } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';

export interface FieldHistoryEvent {
  id: Id;
  occurTime: string;
  operatorName?: string;
  operation: string;
  changes: { code: string; title: string; section: string; rowId?: Id; beforeCount: number; afterCount: number }[];
}

export interface FieldHistoryPage {
  items: FieldHistoryEvent[];
  next?: Id;
}

export const dataChangeLogApi = {
  /** 仅从当前业务记录查看动态字段变更，按事件主键向前翻页。 */
  fieldHistory: (resource: string, id: Id, before?: Id) =>
    getRequest(`/admin/pageFields/${encodeURIComponent(resource)}/${encodeURIComponent(id)}/history`, { before }) as unknown as Promise<
      ResponseModel<FieldHistoryPage>
    >,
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
