import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { Id } from '/@/types/id';

/** 送货公司档案。受控字段未获查看权时服务端省略该属性。 */
export interface BasicDeliveryCompanyVO {
  id: Id;
  version: number;
  code?: string | null;
  name?: string | null;
  categoryId?: Id | null;
  shortName?: string | null;
  linkName?: string | null;
  linkTel?: string | null;
  address?: string | null;
  nameEn?: string | null;
  addressEn?: string | null;
  bim?: string | null;
  tin?: string | null;
  sealFileId?: Id | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  categoryName?: string | null;
  readonly autoCode?: boolean;
  seal?: UploadPreviewFile;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicDeliveryCompanyInput = Pick<
  BasicDeliveryCompanyVO,
  'code' | 'name' | 'categoryId' | 'shortName' | 'linkName' | 'linkTel' | 'address' | 'nameEn' | 'addressEn' | 'bim' | 'tin' | 'sealFileId' | 'remark'
>;

export interface BasicDeliveryCompanyQueryDTO {
  keyword?: string;
  categoryId?: Id;
  disabledFlag?: boolean;
}
