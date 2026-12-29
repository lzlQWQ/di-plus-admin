import type { Id } from '/@/types/id';

/** 送货地址档案。受控字段未获查看权时服务端省略该属性。 */
export interface BasicDeliveryAddressVO {
  id: Id;
  version: number;
  code?: string | null;
  name?: string | null;
  shortName?: string | null;
  address?: string | null;
  linkName?: string | null;
  linkTel?: string | null;
  fax?: string | null;
  postalCode?: string | null;
  factoryDeliveryAddress?: boolean | null;
  nameEn?: string | null;
  addressEn?: string | null;
  nameJa?: string | null;
  addressJa?: string | null;
  remark?: string | null;
  defaultFlag?: boolean | null;
  disabledFlag?: boolean | null;
  readonly autoCode?: boolean;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicDeliveryAddressInput = Pick<
  BasicDeliveryAddressVO,
  | 'code'
  | 'name'
  | 'shortName'
  | 'address'
  | 'linkName'
  | 'linkTel'
  | 'fax'
  | 'postalCode'
  | 'factoryDeliveryAddress'
  | 'nameEn'
  | 'addressEn'
  | 'nameJa'
  | 'addressJa'
  | 'remark'
>;

export interface BasicDeliveryAddressQueryDTO {
  defaultFlag?: boolean;
  keyword?: string;
  disabledFlag?: boolean;
}
