import type { Id } from '/@/types/id';

export interface WarehouseRuleVO {
  id: Id;
  version: number;
  name?: string | null;
  business?: string | null;
  warehouseId?: Id | null;
  warehouseName?: string | null;
  departmentId?: Id | null;
  departmentName?: string | null;
  categoryId?: Id | null;
  categoryName?: string | null;
  priority?: number | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type RuleLink = 'warehouseId' | 'departmentId' | 'categoryId';
export type RuleInput = Pick<WarehouseRuleVO, 'name' | 'business' | RuleLink | 'priority' | 'remark'>;
export type RuleQuery = Pick<WarehouseRuleVO, 'business' | RuleLink | 'disabledFlag'> & { keyword?: string; extensionFilter?: string };
export type RuleImportRow = Record<
  'name' | 'business' | 'warehouseCode' | 'departmentName' | 'categoryCode' | 'priority' | 'remark' | 'extensions',
  string
>;

export interface RecommendationContext {
  field: 'warehouseId' | 'targetWarehouseId';
  purchaseId?: Id;
  materialId?: Id;
  goods?: 'finished' | 'fabric' | 'accessory';
}
