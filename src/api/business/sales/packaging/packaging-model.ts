import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { Values } from '/@/components/business/design/page-design';

export interface PackagingLine {
  id?: Id;
  materialId: Id;
  materialName?: string;
  materialCode?: string;
  usageQty?: string | null;
  lineRemark?: string;
  unitPrice?: string;
  unitId?: Id;
  lineAmount?: string;
  rowExtensions?: Values;
}
export interface Packaging {
  code?: string;
  materialTotal?: string;
  lines?: PackagingLine[];
  id: Id;
  version: number;
  name?: string;
  customerId?: Id;
  customerName?: string;
  supplierId?: Id;
  supplierName?: string;
  packMethod?: number;
  qtyStart?: string;
  qtyEnd?: string;
  lowLimit?: string;
  upLimit?: string;
  capacity?: number;
  boxType?: number;
  unit?: string;
  length?: string;
  width?: string;
  height?: string;
  basePrice?: string;
  formula?: string;
  remark?: string;
  disabledFlag?: boolean;
  boxPrice?: string;
  orderQty?: string;
  minimumQty?: string;
  maximumQty?: string;
  difference?: string;
  boxCount?: string;
  totalPrice?: string;
  createByName?: string;
  createTime?: string;
  updateByName?: string;
  updateTime?: string;
  extensions?: Values;
}
export interface PackagingQuery extends HeaderQuery {
  schemeId?: Id;
  general?: boolean;
  pageNum: number;
  pageSize: number;
  keyword?: string;
  disabledFlag?: boolean;
  customerId?: Id;
  extensionFilter?: string;
}
