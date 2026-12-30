import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import { getRequest, postRequest } from '/@/lib/axios';

export type WarningCategory = '面料' | '辅料';
export interface WarningPurchase {
  id: Id;
  category: WarningCategory;
  warehouseName: string;
  /** 仅用于授权资料回显，转采购继续以预警行 id 为准。 */
  warehouseId?: Id;
  safetyId?: Id;
  itemId: Id;
  itemCode: string;
  itemName: string;
  unit: string;
  color?: string;
  materialBarcode?: string;
  spec?: string;
  balance: string;
  reserved: string;
  available: string;
  lowerQuantity: string;
  upperQuantity?: string;
  draftQuantity: string;
  transitQuantity: string;
  suggestedQuantity: string;
  purchaseHistory: { id: Id; orderNo: string; status: string; quantity: string }[];
}

export const warningPurchaseApi = {
  preview: (id: Id) => getRequest(`/admin/stock/warning/purchases/${encodeURIComponent(id)}`) as unknown as Promise<ResponseModel<WarningPurchase>>,
  save: (source: WarningPurchase, data: object, config?: { params: { pageActions: string } }, additional: WarningPurchase[] = []) => {
    const id = encodeURIComponent(source.id);
    const options = additional.length ? { params: { ...config?.params, additionalIds: additional.map((row) => row.id).join(',') } } : config;
    const request = source.category === '面料'
      ? postRequest(`/admin/order/fabric-purchase/warnings/${id}`, data, ...(options ? [options] : []))
      : postRequest(`/admin/order/accessory-purchase/warnings/${id}`, data, ...(options ? [options] : []));
    return request as unknown as Promise<ResponseModel<Id>>;
  },
};
