import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type InspectionKind = 'FABRIC' | 'ACCESSORY' | 'FINISHED';
export type PlanKind = InspectionKind | 'AQL';
export interface PlanMatch {
  inspectionDate: string;
  kind: InspectionKind;
  customerId?: Id;
  brandId?: Id;
  categoryId?: Id;
  materialId?: Id;
  materialCategoryId?: Id;
  quantity?: string;
}
export interface PlanQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  customerId?: Id;
  brandId?: Id;
  categoryId?: Id;
  materialCategoryId?: Id;
  kind?: PlanKind;
  published?: boolean;
  extensionFilter?: string;
}
export interface PlanFields {
  name?: string;
  kind?: PlanKind;
  effectiveDate?: string;
  customerId?: Id | null;
  brandId?: Id | null;
  categoryId?: Id | null;
  materialCategoryId?: Id | null;
  minQty?: string | null;
  maxQty?: string | null;
  inspectionMethod?: string | null;
  inspectionRate?: string | null;
  fixedQty?: string | null;
  flawStandard?: string | null;
  sortOrder?: number | null;
  requirement?: string | null;
  tolerance?: string | null;
  samplingLevel?: string | null;
  qualityLevel?: string | null;
  firstQty?: number | null;
  lastQty?: number | null;
  sampleQty?: number | null;
  acceptLimit?: number | null;
  rejectLimit?: number | null;
}
export type PlanVersion = { id: Id; version: number };
export type PlanPayload = PlanFields & { extensions?: Values };
export interface QualityPlanVO extends PlanVersion, PlanPayload {
  customerName?: string;
  brandName?: string;
  categoryName?: string;
  materialCategoryName?: string;
  published?: boolean;
  createBy?: Id;
  updateBy?: Id;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
}
