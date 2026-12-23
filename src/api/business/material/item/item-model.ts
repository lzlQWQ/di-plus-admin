import type { Id } from '/@/types/id';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

export interface MaterialElement {
  levelName?: string | null;
  name?: string | null;
  nameEn?: string | null;
  ratio?: number | string | null;
  remark?: string | null;
}

export interface MaterialAttribute {
  name?: string | null;
  valueText?: string | null;
}

export interface MaterialRisk {
  riskType?: string | null;
  content?: string | null;
  advice?: string | null;
  remark?: string | null;
}

export interface MaterialFileNote {
  fileId: Id;
  name?: string | null;
  remark?: string | null;
  note?: string | null;
  portrait?: boolean;
}

/** 面辅料档案按照字段查看权限返回。 */
export interface MaterialSpec {
  name?: string;
  code?: string | null;
  remark?: string | null;
}
export interface ExtraUnit {
  unitId?: Id;
  purchaseQty?: string;
  unitQty?: string;
  remark?: string | null;
}
export interface MaterialSeason {
  yearId?: Id;
  seasonId?: Id;
}
export interface MaterialTarget {
  id: Id;
  version: number;
  code?: string;
  name?: string;
}
export interface MaterialItemVO {
  specs?: MaterialSpec[];
  units?: ExtraUnit[];
  seasons?: MaterialSeason[];
  id: Id;
  version: number;
  code?: string | null;
  readonly autoCode?: boolean;
  imageIds?: Id[] | null;
  imageFiles?: UploadPreviewFile[] | null;
  name?: string | null;
  categoryId?: Id | null;
  specifications?: string[] | null;
  colors?: string[] | null;
  elements?: MaterialElement[];
  attributes?: MaterialAttribute[];
  risks?: MaterialRisk[];
  imageNotes?: MaterialFileNote[];
  attachmentNotes?: MaterialFileNote[];
  composition?: string | null;
  gramWeight?: string | null;
  fabricWidth?: string | null;
  shrinkWarp?: string | null;
  shrinkWeft?: string | null;
  lossRate?: string | null;
  purchaseUnitId?: Id | null;
  processUnitId?: Id | null;
  supplierName?: string | null;
  supplierCode?: string | null;
  costPrice?: string | null;
  purchasePrice?: string | null;
  netPrice?: string | null;
  minOrder?: string | null;
  leadDays?: number | null;
  safetyStock?: string | null;
  attachmentIds?: Id[] | null;
  attachmentFiles?: UploadPreviewFile[] | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateTime?: string | null;
}

export type MaterialItemInput = Pick<
  MaterialItemVO,
  | 'code'
  | 'imageIds'
  | 'name'
  | 'categoryId'
  | 'specs'
  | 'units'
  | 'seasons'
  | 'specifications'
  | 'colors'
  | 'elements'
  | 'attributes'
  | 'risks'
  | 'imageNotes'
  | 'attachmentNotes'
  | 'composition'
  | 'gramWeight'
  | 'fabricWidth'
  | 'shrinkWarp'
  | 'shrinkWeft'
  | 'lossRate'
  | 'purchaseUnitId'
  | 'processUnitId'
  | 'supplierName'
  | 'supplierCode'
  | 'costPrice'
  | 'purchasePrice'
  | 'netPrice'
  | 'minOrder'
  | 'leadDays'
  | 'safetyStock'
  | 'attachmentIds'
  | 'remark'
>;

export interface MaterialItemQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
  categoryId?: Id;
  hasImage?: boolean;
}
