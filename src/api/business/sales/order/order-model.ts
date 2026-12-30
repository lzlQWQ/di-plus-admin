import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Action = 'approve' | 'unapprove' | 'close' | 'reopen' | 'void' | 'submit' | 'withdraw' | 'finance' | 'unfinance';
export type LineAction = 'approveStyle' | 'unapproveStyle' | 'financeStyle' | 'unfinanceStyle' | 'closeLine' | 'reopenLine';
export type Reference = 'customerId' | 'skuId' | 'costMaterialId';
export interface SalesCost {
  id?: Id;
  costMaterialId?: Id;
  costMaterialName?: string;
  costItem?: string;
  costQuantity?: string;
  costPrice?: string;
  costAmount?: string;
  costRemark?: string;
  rowExtensions?: Values;
}
export interface SalesDelivery {
  id: Id;
  documentId: Id;
  salesLineId: Id;
  kind: 'allocate' | 'sale' | 'salereturn';
  date?: string;
  number: string;
  warehouseId?: Id;
  warehouseName: string;
  quantity: string;
  status: string;
}
export interface SalesPieceCode {
  seq: number;
  sku: string;
  skuId?: Id;
  pieceCode: string;
}
export interface ProductionLink {
  id: Id;
  orderNo: string;
  status: string;
  lineIds: Id[];
}
export type SalesImport = Record<string, string>;

export interface SalesLine {
  id?: Id;
  skuId?: Id;
  skuLabel?: string;
  styleCode?: string;
  styleName?: string;
  barcode?: string;
  color?: string;
  size?: string;
  brandName?: string;
  subItemCode?: string;
  po?: string;
  quantity?: string;
  price?: string;
  amount?: string;
  used?: string;
  available?: string;
  styleApproved?: string;
  styleFinanceApproved?: string;
  lineClosed?: string;
  lineRemark?: string;
  rowExtensions?: Values;
}

export interface SalesOrder {
  subItems?: { id: Id; salesLineId: Id; parentSkuId?: Id; childSkuId?: Id; parent: string; child: string; quantity: string }[];
  id: Id;
  version: number;
  number?: string;
  status?: string;
  financeApproved?: string;
  date?: string | null;
  customerId?: Id;
  customerName?: string;
  shop?: string;
  dueDate?: string | null;
  remark?: string;
  totalQuantity?: string;
  totalAmount?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Values;
  lines?: SalesLine[];
  costs?: SalesCost[];
  costTotal?: string;
  estimatedProfit?: string;
}

export interface Query extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: string;
  shop?: string;
  customerId?: Id;
  startDate?: string;
  endDate?: string;
  extensionFilter?: string;
}
