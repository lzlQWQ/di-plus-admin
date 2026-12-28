import type { Id } from '/@/types/id';

/** 供应商地址档案。受控字段未获查看权时服务端省略该属性。 */
export interface PartnerSupplierAddressVO {
  id: Id;
  version: number;
  supplierId?: Id | null;
  name?: string | null;
  linkAddress?: string | null;
  linkName?: string | null;
  linkTel?: string | null;
  email?: string | null;
  faxNumber?: string | null;
  otherAddress?: string | null;
  countryId?: Id | null;
  placeOrigin?: string | null;
  purchasePeriod?: number | null;
  deliveryType?: string | null;
  payType?: string | null;
  invoiceType?: string | null;
  taxRate?: string | null;
  currencyId?: Id | null;
  exchangeRate?: string | null;
  standardMoney?: string | null;
  payee?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  bankAccountTwo?: string | null;
  alipayAccount?: string | null;
  creditCode?: string | null;
  enterpriseTaxNumber?: string | null;
  voucherSubjectId?: Id | null;
  voucherSubjectName?: string | null;
  covenantId?: Id | null;
  covenantName?: string | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  supplierName?: string | null;
  countryName?: string | null;
  currencyName?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type PartnerSupplierAddressInput = Pick<
  PartnerSupplierAddressVO,
  | 'supplierId'
  | 'name'
  | 'linkAddress'
  | 'linkName'
  | 'linkTel'
  | 'email'
  | 'faxNumber'
  | 'otherAddress'
  | 'countryId'
  | 'placeOrigin'
  | 'purchasePeriod'
  | 'deliveryType'
  | 'payType'
  | 'invoiceType'
  | 'taxRate'
  | 'currencyId'
  | 'exchangeRate'
  | 'standardMoney'
  | 'payee'
  | 'bankName'
  | 'bankAccount'
  | 'bankAccountTwo'
  | 'alipayAccount'
  | 'creditCode'
  | 'enterpriseTaxNumber'
  | 'voucherSubjectId'
  | 'voucherSubjectName'
  | 'covenantId'
  | 'covenantName'
  | 'remark'
>;

export interface PartnerSupplierAddressQueryDTO {
  keyword?: string;
  supplierId?: Id;
  countryId?: Id;
  currencyId?: Id;
  disabledFlag?: boolean;
}
