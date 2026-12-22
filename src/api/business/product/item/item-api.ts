import { getRequest, postRequest, putRequest, deleteRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Item, ItemInput, ItemQuery, Identity, Combination, Mapping } from './item-model';

type Result<T = void> = Promise<ResponseModel<T>>;
export const itemApi = {
  page: (query: ItemQuery) => getRequest('/admin/product/item/page', query) as unknown as Result<PageResultModel<Item>>,
  detail: (id: Id, ownerSetId?: Id | null) => getRequest(`/admin/product/item/${id}`, { ownerSetId }) as unknown as Result<Item>,
  create: (input: ItemInput) => postRequest('/admin/product/item', input) as unknown as Result<Id>,
  update: (input: ItemInput) => putRequest('/admin/product/item', input) as unknown as Result,
  remove: (data: Identity) => deleteRequest('/admin/product/item', data) as unknown as Result,
  status: (data: Identity, disabledFlag: boolean) => putRequest('/admin/product/item/status', { ...data, disabledFlag }) as unknown as Result,
  generate: (data: Identity, barcodes?: Combination[]) => postRequest('/admin/product/item/sku', { ...data, barcodes }) as unknown as Result<number>,
  prices: (data: Identity) => putRequest('/admin/product/item/sku/price', data) as unknown as Result<number>,
  approval: (data: Identity, skuId: Id, priceApprovedFlag: boolean) =>
    putRequest('/admin/product/item/sku/approval', { ...data, skuId, priceApprovedFlag }) as unknown as Result,
  skuStatus: (data: Identity, skuId: Id, disabledFlag: boolean) =>
    putRequest('/admin/product/item/sku/status', { ...data, skuId, disabledFlag }) as unknown as Result,
  map: (data: Identity, skuId: Id, mappings: Mapping[]) =>
    putRequest('/admin/product/item/sku/mapping', { ...data, skuId, mappings }) as unknown as Result,
};
