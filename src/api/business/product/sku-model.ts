import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Values } from '/@/components/business/design/page-design';
import type { Id } from '/@/types/id';

export type SkuModule = 'productBarcode' | 'productPrice';
export type SkuAction = 'enable' | 'disable' | 'approve' | 'revoke';
export const amounts = ['tagPrice', 'outPrice', 'costPrice'] as const;
export const periods = ['effectiveFrom', 'effectiveTo'] as const;
export const dimensions = ['itemColorId', 'itemSizeId', 'itemBrandId'] as const;
export const barcodeDetails = ['subItemCode', 'subItemName', 'brandItemCode', 'oldBarcode', 'externalBarcode'] as const;
export const barcodeFields = ['barcode', ...barcodeDetails] as const;
export const barcodeMaxLength = { barcode: 150, subItemCode: 64, subItemName: 128, brandItemCode: 64, oldBarcode: 64, externalBarcode: 100 } as const;
export type BarcodeDetails = Partial<Record<typeof barcodeDetails[number], string | null>>;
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
  subItemCode: '子款号',
  subItemName: '子款名',
  brandItemCode: '品牌款号',
  oldBarcode: '原条码',
  externalBarcode: '外部条码',
  barcodeApprovedFlag: '条码审核',
  barcodeApproverName: '条码审核人',
  barcodeApproveTime: '条码审核时间',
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

export interface SkuQuery extends PageParamModel, Partial<Record<typeof filters[number] | typeof barcodeDetails[number], string>> {
  itemId?: Id;
  barcodeApprovedFlag?: boolean;
  disabledFlag?: boolean;
  priceApprovedFlag?: boolean;
  effectiveDate?: string | null;
  extensionFilter?: string;
}

export interface CandidateQuery extends PageParamModel {
  id?: Id;
  keyword?: string;
  subItemCode?: string;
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

export interface SkuInput extends BarcodeDetails {
  rowExtensions?: Values;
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

// 服务端在当前款号、规格维度和标准档案的授权交集内返回。款内行键不等同标准档案键。
export interface SkuSources {
  readonly colorId?: Id | null;
  readonly sizeId?: Id | null;
  readonly brandId?: Id | null;
}

export interface SkuOption extends SkuInput, Partial<SkuIdentity>, SkuSources {
  previousPrices?: (Pick<SkuInput, 'tagPrice' | 'outPrice' | 'costPrice' | 'effectiveFrom' | 'effectiveTo'> & { changeTime: string })[];
  extensions?: Values;
  combinationEditable?: boolean;
  itemCode?: string;
  itemName?: string;
  colorName?: string;
  sizeName?: string;
  brandName?: string;
  disabledFlag?: boolean;
  priceApprovedFlag?: boolean;
  barcodeApprovedFlag?: boolean;
  barcodeApproverName?: string;
  barcodeApproveTime?: string;
  createTime?: string;
  updateTime?: string;
}

export type SkuRecord = SkuOption & Pick<SkuIdentity, 'id' | 'version'>;
