/* * 表格自定义列 * * @author lzl
 * @date 2026-08-19
 */ import { putRequest, getRequest, deleteRequest } from '/@/lib/axios';

export interface TableColumnUpdateParam {
  tableId: number;
  [key: string]: unknown;
}

export const tableColumnApi = {
  // 修改表格列 @author lzl

  update: (param: TableColumnUpdateParam) => {
    return putRequest('/admin/support/tableColumn', param);
  }, // 查询表格列 @author lzl

  queryColumns: (tableId: number) => {
    return getRequest(`/admin/support/tableColumn/${tableId}`);
  }, // 删除表格列 @author lzl

  delete: (tableId: number) => {
    return deleteRequest(`/admin/support/tableColumn/${tableId}`);
  },
};
