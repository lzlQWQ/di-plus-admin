import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type InspectionKind = 'FABRIC' | 'ACCESSORY' | 'FINISHED';
export type PlanKind = InspectionKind | 'AQL';
export interface PlanMatch {
  inspectionDate: string;
  kind: InspectionKind;
  customerId?: Id;
}
export interface PlanQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  customerId?: Id;
  kind?: PlanKind;
  published?: boolean;
  extensionFilter?: string;
}
export interface PlanFields {
  name?: string;
  kind?: PlanKind;
  effectiveDate?: string;
  customerId?: Id | null;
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
  published?: boolean;
  createBy?: Id;
  updateBy?: Id;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
}
