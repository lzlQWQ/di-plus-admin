import type { Id } from '/@/types/id';

/** 国家地区档案。受控字段未获查看权时服务端省略该属性。 */
export interface BasicCountryVO {
  id: Id;
  version: number;
  name?: string | null;
  shortCode?: string | null;
  enName?: string | null;
  parentId?: Id | null;
  sortOrder?: number | null;
  gspFormName?: string | null;
  gspFormNo?: string | null;
  categoryIdentification?: string | null;
  tagCategory?: string | null;
  mainLabel?: string | null;
  washedLabel?: string | null;
  sizeLabel?: string | null;
  listingLabel?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameJa?: string | null;
  nameVi?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicCountryInput = Pick<
  BasicCountryVO,
  | 'name'
  | 'shortCode'
  | 'enName'
  | 'parentId'
  | 'sortOrder'
  | 'gspFormName'
  | 'gspFormNo'
  | 'categoryIdentification'
  | 'tagCategory'
  | 'mainLabel'
  | 'washedLabel'
  | 'sizeLabel'
  | 'listingLabel'
  | 'nameEn'
  | 'nameTw'
  | 'nameJa'
  | 'nameVi'
>;

export interface BasicCountryQueryDTO {
  keyword?: string;
}
