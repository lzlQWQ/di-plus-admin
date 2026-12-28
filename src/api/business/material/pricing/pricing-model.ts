import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

export type PricingStatus = 'DRAFT' | 'APPROVED' | 'DISABLED';
export interface PricingQuery extends PageParamModel {
  materialId?: Id;
  accessoryFlag?: boolean;
  supplierId?: Id;
  status?: PricingStatus;
  extensionFilter?: string;
}
export interface PricingConditions {
  materialId?: Id;
  supplierId?: Id;
  currencyId?: Id;
  spec?: string;
  colorCode?: string;
  unitName?: string;
}
export interface PricingInput extends PricingConditions {
  minQty?: string;
  lossRate?: string;
  price?: string;
  validFrom?: string;
  validTo?: string;
  remark?: string;
}
export interface PricingKey {
  id: Id;
  version: number;
}
export interface MaterialPricingVO extends PricingInput, PricingKey {
  accessoryFlag?: boolean;
  materialCode?: string;
  materialName?: string;
  supplierName?: string;
  currencyName?: string;
  status?: PricingStatus;
  extensions?: Record<string, string[]>;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
}
export interface MatchQuery extends PricingConditions {
  quantity?: string;
  date?: string;
}
export interface PriceHistory extends PricingConditions {
  orderNo?: string;
  orderDate?: string;
  price?: string;
  quantity?: string;
}
export type PricingPatch = { [K in keyof PricingInput]?: PricingInput[K] | null } & { extensions?: Record<string, string[]> };
