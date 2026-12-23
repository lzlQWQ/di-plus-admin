import type { Id } from '/@/types/id';

/** 尺码组。受控字段未获查看权时服务端省略该属性。 */
export interface ProductSizeGroupVO {
  id: Id;
  version: number;
  code?: string | null;
  readonly autoCode?: boolean;
  name?: string | null;
  groupType?: number | null;
  sortOrder?: number | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type ProductSizeGroupInput = Pick<ProductSizeGroupVO, 'code' | 'name' | 'groupType' | 'sortOrder'>;

export interface ProductSizeGroupQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
}

/** 尺码。受控字段未获查看权时服务端省略该属性。 */
export interface ProductSizeVO {
  id: Id;
  version: number;
  groupId?: Id | null;
  code?: string | null;
  readonly autoCode?: boolean;
  name?: string | null;
  customerCode?: string | null;
  customerProductName?: string | null;
  aliasName?: string | null;
  sizeSpec?: string | null;
  cupModel?: string | null;
  model1?: string | null;
  model2?: string | null;
  model3?: string | null;
  model4?: string | null;
  sortOrder?: number | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type ProductSizeInput = Pick<
  ProductSizeVO,
  'groupId' | 'code' | 'name' | 'customerCode' | 'customerProductName' | 'aliasName' | 'sizeSpec' | 'cupModel' | 'model1' | 'model2' | 'model3' | 'model4' | 'sortOrder'
>;

export interface ProductSizeQueryDTO {
  keyword?: string;
  groupId?: Id;
  disabledFlag?: boolean;
}
