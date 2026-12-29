import { getRequest, postRequest } from '/@/lib/axios';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';

export type StockRow = {
  id: Id;
  pieceCode: string;
  warehouseId: Id;
  warehouse: string;
  color: string;
  size: string;
  movement?: string;
  delta?: number;
  balance?: number;
  createTime?: string;
};
export type StockPage = {
  number: string;
  version: number;
  list: StockRow[];
  total: number;
  warehouses: { id: Id; label: string }[];
};
export type StockQuery = HeaderQuery & {
  sourceId: Id;
  pageNum: number;
  pageSize: number;
  pieceCode?: string;
  currentOnly: boolean;
  warehouseId?: Id;
};
type Access = {
  hasPermission(key: string): boolean;
  canViewField(resource: string, field: string): boolean;
  canEditField(resource: string, field: string): boolean;
};
export const operations = { stockIn: '扫码入库', stockOut: '扫码出库', stockReverse: '冲销收发' };
export type Operation = keyof typeof operations;
export function stockAccess(user: Access, operation?: Operation) {
  return (
    ['sample:order:query', 'sample:order:stock', 'sample:loan:query', 'product:item:query', 'basic:warehouse:query'].every((key) =>
      user.hasPermission(key)
    ) &&
    ['code', 'name', 'type'].every((key) => user.canViewField('basicWarehouse', key)) &&
    ['code', 'name', 'colors', 'sizes'].every((key) => user.canViewField('productItem', key)) &&
    ['number', 'status', 'styleId', 'pieceCode', 'lines', 'color', 'size', 'quantity', 'stockWarehouseId'].every((key) =>
      user.canViewField('sampleOrder', key)
    ) &&
    (!operation ||
      (user.hasPermission('sample:order:' + operation) &&
        user.canEditField('sampleOrderCreate', 'stockWarehouseId') &&
        ['stockAction', 'stockDelta', 'stockBalance'].every((key) => user.canViewField('sampleOrder', key))))
  );
}
export function stockPage(query: StockQuery) {
  return getRequest('/admin/sample/order/stock/page', query) as unknown as Promise<ResponseModel<StockPage>>;
}

export function postStock(operation: Operation, sourceId: Id, version: number, pieceCode: string, warehouseId: Id, eventId?: Id) {
  const body = { sourceId, version, pieceCode, warehouseId };
  if (operation === 'stockReverse') {
    if (!eventId) throw new Error('请选择原流水');
    return postRequest('/admin/sample/order/stock/reversals', { ...body, eventId }) as unknown as Promise<ResponseModel<Id>>;
  }
  if (operation === 'stockIn') return postRequest('/admin/sample/order/stock/receipts', body) as unknown as Promise<ResponseModel<Id>>;
  return postRequest('/admin/sample/order/stock/issues', body) as unknown as Promise<ResponseModel<Id>>;
}
