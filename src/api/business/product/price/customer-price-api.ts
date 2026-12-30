import type { SkuSources } from '/@/api/business/product/sku-model';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Values } from '/@/components/business/design/page-design';
import type { Id } from '/@/types/id';

export type PriceKind = 'customer' | 'tier';
export type PriceAction = 'approve' | 'revoke';

export interface CustomerPriceQuery extends PriceSkuQuery {
  kind: PriceKind;
  extensionFilter?: string;
  customerId?: Id;
  priceType?: string;
  approvedFlag?: boolean;
  effectiveDate?: string | null;
}
export interface PriceSkuQuery extends PageParamModel, HeaderQuery {
  skuId?: Id;
  keyword?: string;
  barcode?: string;
  itemId?: Id;
  colorName?: string;
  sizeName?: string;
}
export interface PriceSku extends SkuSources {
  skuId?: Id;
  skuVersion?: number;
  itemId?: Id;
  itemCode?: string;
  itemName?: string;
  subItemCode?: string;
  colorName?: string;
  sizeName?: string;
  brandName?: string;
  barcode?: string;
}
export interface PriceEdit {
  po?: string | null;
  price?: string | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  remark?: string | null;
}
export interface PriceDraft extends PriceSku, PriceEdit {
  customerId?: Id;
  customerName?: string;
  priceType?: string;
}
interface Identity {
  id: Id;
  version: number;
}
export interface CustomerPrice extends Identity, PriceDraft {
  extensions?: Values;
  previousPrices?: (Pick<PriceEdit, 'price' | 'po' | 'effectiveFrom' | 'effectiveTo'> & { changeTime: string })[];
  history?: { time: string; operation: string }[];
  approvedFlag?: boolean;
  approveTime?: string;
  createTime?: string;
  updateTime?: string;
}
export type PriceCreate = PriceEdit & { skuId: Id; skuVersion: number; price: string } &
  ({ customerId: Id; priceType?: never } | { priceType: string; customerId?: never });

type Result<T = void> = Promise<ResponseModel<T>>;
export interface PriceQuote {
  po?: string | null;
  skuId: Id;
  skuVersion: number;
  price: string;
  source: PriceKind | 'regular';
}

export const customerPriceApi = {
  page: (query: CustomerPriceQuery) => getRequest('/admin/product/customer-price/page', query) as unknown as Result<PageResultModel<CustomerPrice>>,
  exportExcel: (query: CustomerPriceQuery) => getDownload('/admin/product/customer-price/exports', query),
  detail: (id: Id) => getRequest(`/admin/product/customer-price/${id}`) as unknown as Result<CustomerPrice>,
  candidates: (query: PriceSkuQuery) => getRequest('/admin/product/customer-price/sku/page', query) as unknown as Result<PageResultModel<PriceSku>>,
  create: (body: PriceCreate) => postRequest('/admin/product/customer-price', body) as unknown as Result<Id>,
  update: (body: PriceEdit & Identity) => putRequest('/admin/product/customer-price', body) as unknown as Result,
  batch: (targets: (Identity & { price: string })[]) => putRequest('/admin/product/customer-price/batch', { targets }) as unknown as Result,
  approve: (body: Identity) => putRequest('/admin/product/customer-price/approval', body),
  revoke: (body: Identity) => putRequest('/admin/product/customer-price/revocation', body),
  quote: (params: { skuId: Id; skuVersion: number; customerId: Id; effectiveDate: string; po?: string }) =>
    getRequest('/admin/product/customer-price/quote', params) as unknown as Result<PriceQuote>,
};
