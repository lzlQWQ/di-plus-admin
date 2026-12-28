import type {SessionRequestConfig} from '/@/lib/axios';
import type { SessionSnapshot } from '/@/lib/session-response';
import { getDownload, getRequest, postRequest, putRequest, deleteRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { Item, ItemInput, ItemQuery, Identity, Combination, Mapping, ProductOption, OptionInput, Sku } from './item-model';

type Result<T = void> = Promise<ResponseModel<T>>;
export const itemApi = {
  exportExcel: (query: ItemQuery) => getDownload('/admin/product/item/exports', query),
  move: (categoryId: Id, rows: Identity[]) => putRequest('/admin/product/item/category', { categoryId, rows }),
  pictures: (rows: (Identity & { fileId: Id; imageType: number; colorCode?: string })[]) => putRequest('/admin/product/item/pictures', { rows }),
  options: (sessionSnapshot: SessionSnapshot) =>
    getRequest('/admin/product/item/options', undefined, { sessionSnapshot }) as unknown as Result<ProductOption[]>,
  addOption: ({ id, ...input }: OptionInput, sessionSnapshot: SessionSnapshot) =>
    postRequest('/admin/product/item/options', { ...input, itemId: id }, { sessionSnapshot }) as unknown as Result<ProductOption>,
  page: (query: ItemQuery) => getRequest('/admin/product/item/page', query) as unknown as Result<PageResultModel<Item>>,
  detail: (id: Id, ownerSetId?: Id | null) => getRequest(`/admin/product/item/${id}`, { ownerSetId }) as unknown as Result<Item>,
  create: (input: ItemInput, config?:SessionRequestConfig) => postRequest('/admin/product/item', input,config) as unknown as Result<Id>,
  update: (input: ItemInput, config?:SessionRequestConfig) => putRequest('/admin/product/item', input,config) as unknown as Result,
  remove: (data: Identity) => deleteRequest('/admin/product/item', data) as unknown as Result,
  status: (data: Identity, disabledFlag: boolean) => putRequest('/admin/product/item/status', { ...data, disabledFlag }) as unknown as Result,
  generate: (data: Identity, barcodes?: Combination[], rowExtensions?: Sku['rowExtensions'], itemBrandIds?: Id[]) =>
    postRequest('/admin/product/item/sku', { ...data, barcodes, rowExtensions, ...(itemBrandIds?.length ? { itemBrandIds } : {}) }) as unknown as Result<number>,
  prices: (data: Identity) => putRequest('/admin/product/item/sku/price', data) as unknown as Result<number>,
  approval: (data: Identity, skuId: Id, priceApprovedFlag: boolean) =>
    putRequest('/admin/product/item/sku/approval', { ...data, skuId, priceApprovedFlag }) as unknown as Result,
  skuStatus: (data: Identity, skuId: Id, disabledFlag: boolean) =>
    putRequest('/admin/product/item/sku/status', { ...data, skuId, disabledFlag }) as unknown as Result,
  map: (data: Identity, skuId: Id, mappings: Mapping[]) =>
    putRequest('/admin/product/item/sku/mapping', { ...data, skuId, mappings }) as unknown as Result,
};
