import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Line } from '/@/api/business/order/order-api';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';

export interface FinishedHold {
  id?: Id;
  lineId: Id;
  lotId: Id;
  batch: string;
  warehouseName: string;
  quantity?: string;
  available?: string;
}

interface Access {
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, field: string) => boolean;
  canEditField: (resource: string, field: string) => boolean;
}

export function holdAccess(user: Access) {
  const view = (resource: string, names: string[]) => names.every((name) => user.canViewField(resource, name));
  const keys = ['lineId', 'lotId', 'quantity'];
  const read =
    ['order:productionorder:query', 'stock:finished:query', 'basic:warehouse:query'].every((key) => user.hasPermission(key)) &&
    view('basicWarehouse', ['code', 'name']) &&
    view('productionOrder', ['orderNo', 'status', 'lines']) &&
    view('productionOrderLine', ['itemId', 'color', 'sizeName', 'quantity']) &&
    view('stockFinished', ['batch', 'color', 'size', 'warehouseName', 'available', 'reserved', 'balance', 'itemCode']) &&
    view('productionFinishedHold', keys);
  return {
    read,
    add:
      read &&
      user.hasPermission('order:productionorder:holdFinished') &&
      view('productionOrder', ['adjustmentStatus']) &&
      keys.every((k) => user.canEditField('productionFinishedHoldCreate', k)),
    release: read && user.hasPermission('order:productionorder:releaseFinished'),
  };
}

export function holdLineLabel(row: Line, index: number) {
  return [`第 ${index + 1} 行`, row.itemCode, row.itemName, row.color, row.sizeName, row.quantity && `${row.quantity} 件`]
    .filter(Boolean)
    .join(' · ');
}

export function validPieces(quantity?: string, available?: string) {
  return (
    !!quantity &&
    /^[1-9]\d{0,17}$/.test(quantity) &&
    !!available &&
    /^\d+(\.\d+)?$/.test(available) &&
    BigInt(quantity) <= BigInt(available.split('.')[0])
  );
}

export const finishedHolds = {
  list: (id: Id) => getRequest(`/admin/order/production-order/${id}/finished-holds`) as unknown as Promise<ResponseModel<FinishedHold[]>>,
  lots: (id: Id, lineId: Id, warehouseId: Id) =>
    getRequest(`/admin/order/production-order/${id}/finished-lots`, { lineId, warehouseId }) as unknown as Promise<ResponseModel<FinishedHold[]>>,
  create: (id: Id, version: number, lineId: Id, lotId: Id, quantity: string) =>
    postRequest('/admin/order/production-order/finished-holds', { id, version, lineId, lotId, quantity }),
  release: (id: Id, version: number, holdId: Id) => putRequest('/admin/order/production-order/finished-holds/releases', { id, version, holdId }),
};
