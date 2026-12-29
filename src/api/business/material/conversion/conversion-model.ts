import type { Id } from '/@/types/id';

/** 单位换算按照字段查看权限返回。 */
export interface MaterialConversionVO {
  id: Id;
  version: number;
  name?: string | null;
  purchaseUnitId?: Id | null;
  processUnitId?: Id | null;
  byWeight?: boolean | null;
  purchaseQty?: string | null;
  processQty?: string | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  sortOrder?: number | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type MaterialConversionInput = Pick<
  MaterialConversionVO,
  'name' | 'purchaseUnitId' | 'processUnitId' | 'byWeight' | 'purchaseQty' | 'processQty' | 'remark'
>;

export interface MaterialConversionQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
}
