import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Values } from '/@/components/business/design/page-design';
import type { Id } from '/@/types/id';

export type SkuModule = 'productBarcode' | 'productPrice';
export type SkuAction = 'enable' | 'disable' | 'approve' | 'revoke';
export const amounts = ['tagPrice', 'outPrice', 'costPrice'] as const;
export const periods = ['effectiveFrom', 'effectiveTo'] as const;
export const dimensions = ['itemColorId', 'itemSizeId', 'itemBrandId'] as const;
export const filters = ['itemCode', 'itemName', 'colorName', 'sizeName', 'brandName', 'barcode'] as const;

export const labels = {
  itemId: '款号',
  itemCode: '款号',
  itemName: '款名',
  itemColorId: '款色',
  colorName: '款色',
  itemSizeId: '款码',
  sizeName: '款码',
  itemBrandId: '品牌',
  brandName: '品牌',
  barcode: '条码',
  disabledFlag: '规格状态',
  priceApprovedFlag: '价格审核',
  tagPrice: '吊牌价',
  outPrice: '出货价',
  costPrice: '成本价',
  effectiveFrom: '生效日期',
  effectiveTo: '失效日期（含）',
  createTime: '创建时间',
  updateTime: '更新时间',
};
export type SkuField = keyof typeof labels;

export interface SkuQuery extends PageParamModel, Partial<Record<typeof filters[number], string>> {
  disabledFlag?: boolean;
  priceApprovedFlag?: boolean;
  effectiveDate?: string | null;
  extensionFilter?: string;
}

export interface CandidateQuery extends PageParamModel {
  keyword?: string;
  barcode?: string;
  itemId?: Id;
  colorName?: string;
  sizeName?: string;
  brandName?: string;
}

export interface SkuIdentity {
  itemId: Id;
  id: Id;
  version: number;
}

export interface SkuInput {
  itemId?: Id;
  itemVersion?: number;
  itemColorId?: Id;
  itemSizeId?: Id;
  itemBrandId?: Id | null;
  barcode?: string;
  tagPrice?: string | null;
  outPrice?: string | null;
  costPrice?: string | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
}

export interface SkuOption extends SkuInput, Partial<SkuIdentity> {
  extensions?: Values;
  combinationEditable?: boolean;
  itemCode?: string;
  itemName?: string;
  colorName?: string;
  sizeName?: string;
  brandName?: string;
  disabledFlag?: boolean;
  priceApprovedFlag?: boolean;
  createTime?: string;
  updateTime?: string;
}

export type SkuRecord = SkuOption & Pick<SkuIdentity, 'id' | 'version'>;
