import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { Id } from '/@/types/id';

/** 公司档案。受控字段未获查看权时服务端省略该属性。 */
export interface BasicCompanyVO {
  id: Id;
  version: number;
  code?: string | null;
  name?: string | null;
  shortName?: string | null;
  disabledFlag?: boolean | null;
  linkName?: string | null;
  linkTel?: string | null;
  companyAddress?: string | null;
  currencyId?: Id | null;
  settleCurrencyId?: Id | null;
  multipleVouchers?: boolean | null;
  taxNo?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  bankAddress?: string | null;
  sealFileId?: Id | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameJa?: string | null;
  nameVi?: string | null;
  readonly autoCode?: boolean;
  currencyName?: string | null;
  settleCurrencyName?: string | null;
  seal?: UploadPreviewFile;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicCompanyInput = Pick<
  BasicCompanyVO,
  | 'code'
  | 'name'
  | 'shortName'
  | 'linkName'
  | 'linkTel'
  | 'companyAddress'
  | 'currencyId'
  | 'settleCurrencyId'
  | 'multipleVouchers'
  | 'taxNo'
  | 'bankName'
  | 'bankAccount'
  | 'bankAddress'
  | 'sealFileId'
  | 'nameEn'
  | 'nameTw'
  | 'nameJa'
  | 'nameVi'
>;

export interface BasicCompanyQueryDTO {
  keyword?: string;
  bankName?: string;
  disabledFlag?: boolean;
}
