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
  id?: Id;
  defaultSpec?: boolean | null;
  specPrice?: string | null;
  specWeight?: string | null;
  specLength?: string | null;
  specWidth?: string | null;
  specHeight?: string | null;
  specDiameter?: string | null;
  specThickness?: string | null;
  innerDiameter?: string | null;
  holeDiameter?: string | null;
  webbingHole?: string | null;
  specNameJa?: string | null;
  name?: string;
  code?: string | null;
  remark?: string | null;
}
export interface ExtraUnit {
  defaultUnit?: boolean | null;
  clothWeight?: string | null;
  spaceDiff?: string | null;
  paperPot?: string | null;
  unitId?: Id;
  purchaseQty?: string;
  unitQty?: string;
  remark?: string | null;
}
export interface MaterialSeason {
  yearId?: Id;
  seasonId?: Id;
}
export interface MaterialBarcode {
  materialId: Id;
  barcode: string;
  colorCode: string;
  spec: string;
}
export interface MaterialChange {
  id: Id;
  version: number;
  changeName?: string;
  changeCategoryId?: Id;
  changeReason: string;
}

export interface MaterialTarget {
  id: Id;
  version: number;
  code?: string;
  name?: string;
}
export interface MaterialLocation {
  id?: Id;
  specName?: string;
  colorCode?: string;
  locationId?: Id;
}

export interface MaterialLocationView extends MaterialLocation {
  locationName?: string;
  warehouseId?: Id;
  warehouseName?: string;
  enabled?: boolean;
}

export interface MaterialItemVO {
  mainName?: string;
  firstName?: string;
  srmCategoryId?: Id;
  srmCategoryName?: string;
  normalizeIssue?: string | null;
  supplierArchiveCode?: string;
  supplierArchiveName?: string;
  purchaseUnitText?: string;
  categoryAlias?: string;
  sourceId?: string;
  lastSyncTime?: string;
  readonly barcodes?: MaterialBarcode[] | null;
  changeName?: string | null;
  changeCategoryId?: Id | null;
  changeReason?: string | null;
  changeState?: 'PENDING' | 'APPROVED' | 'REVOKED' | null;
  mergedIntoId?: Id | null;
  mergedIntoName?: string | null;
  locations?: MaterialLocationView[];
  locationNames?: string;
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
  supplierId?: Id | null;
  supplierName?: string | null;
  supplierCode?: string | null;
  voucherSubjectId?: Id | null;
  voucherSubjectName?: string | null;
  bindItemId?: Id | null;
  bindItemName?: string | null;
  clothingCategoryId?: Id | null;
  clothingCategoryName?: string | null;
  customerIds?: Id[];
  customerNames?: string[] | null;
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
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type MaterialItemInput = {
  locations?: MaterialLocation[];
  srmCategoryId?: Id;
  selectionConfirmed?: boolean;
  selectionReason?: string;
  selectionStamp?: string;
} & Pick<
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
  | 'supplierId'
  | 'supplierName'
  | 'supplierCode'
  | 'voucherSubjectId'
  | 'bindItemId'
  | 'clothingCategoryId'
  | 'customerIds'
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
  normalized?: boolean;
  code?: string;
  name?: string;
  firstName?: string;
  srmCategoryId?: Id;
  supplierId?: Id;
  formerSupplierId?: Id;
  supplyArchiveId?: Id;
  supplierArchiveCode?: string;
  supplierArchiveName?: string;
  locationName?: string;
  voucherSubjectId?: Id;
  bindItemId?: Id;
  clothingCategoryId?: Id;
  customerId?: Id;
  keyword?: string;
  disabledFlag?: boolean;
  categoryId?: Id;
  hasImage?: boolean;
}
