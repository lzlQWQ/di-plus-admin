import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Action = 'approve' | 'unapprove' | 'close' | 'reopen' | 'void';
export type Reference = 'customerId' | 'skuId';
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
  lineRemark?: string;
  rowExtensions?: Values;
}

export interface SalesOrder {
  id: Id;
  version: number;
  number?: string;
  status?: string;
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
