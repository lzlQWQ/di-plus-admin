import type { Id } from '/@/types/id';

/** 品牌档案。受控字段未获查看权时服务端省略该属性。 */
export interface ProductBrandVO {
  id: Id;
  version: number;
  code?: string | null;
  readonly autoCode?: boolean;
  name?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  tianxinCode?: string | null;
  grossMarginRate?: string | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateTime?: string | null;
}

export type ProductBrandInput = Pick<
  ProductBrandVO,
  'code' | 'name' | 'nameEn' | 'nameTw' | 'nameVi' | 'nameJa' | 'tianxinCode' | 'grossMarginRate' | 'remark'
>;

export interface ProductBrandQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
}
