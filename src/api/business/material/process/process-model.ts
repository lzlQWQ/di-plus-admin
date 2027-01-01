import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type OwnerKind = 'DEVELOPMENT' | 'FABRIC';
export type ProcessSource = OwnerKind | 'ACCESSORY' | 'OUTSOURCE' | 'SUPPLIER' | 'FACTORY' | 'STYLE';
export type ProcessStatus = 'DRAFT' | 'APPROVED';
export type ReferenceKey = 'ownerId' | 'operationId' | 'processingMaterialId' | 'recipientId' | 'materialId' | 'styleId' | 'supplierId';
export type Group = 'steps' | 'materials' | 'crafts';
export type ProcessOption = { value: Id; label: string; version: number; active: boolean };
export type ProcessKey = { id: Id; version: number; ownerVersion: number };
export type ProcessAction = 'approve' | 'unapprove' | 'delete';
export type ExtensionValues = Record<string, string[]>;
export type RowKey =
  | 'operationId'
  | 'inputType'
  | 'processingMaterialId'
  | 'recipientKind'
  | 'recipientId'
  | 'price'
  | 'wasteRate'
  | 'ratioNote'
  | 'requirement'
  | 'stepRemark'
  | 'materialKind'
  | 'materialId'
  | 'styleId'
  | 'supplierId'
  | 'colorCode'
  | 'colorName'
  | 'ratio'
  | 'quantity'
  | 'unit'
  | 'fabricColorMatch'
  | 'buckleSpec'
  | 'orientation'
  | 'lengthNote'
  | 'compositeSpec'
  | 'generateOrder'
  | 'model'
  | 'weight'
  | 'lineRemark'
  | 'craft'
  | 'craftRemark';
export type RowValue = string | number | boolean | null | undefined;
export type ProcessRow = Partial<Record<RowKey, RowValue>> & {
  id?: Id;
  stepId?: Id;
  stepSeq?: number;
  materialSeq?: number;
  craftSeq?: number;
  localKey?: string;
  rowExtensions?: ExtensionValues;
  operationLabel?: string;
  processingMaterialLabel?: string;
  recipientLabel?: string;
  materialLabel?: string;
  styleLabel?: string;
  supplierLabel?: string;
};
export type ProcessRows = Partial<Record<Group, ProcessRow[]>>;
export type ProcessDraft = ProcessRows & {
  id?: Id;
  version?: number;
  ownerKind?: OwnerKind;
  ownerId?: Id;
  ownerVersion?: number;
  ownerLabel?: string;
  remark?: string;
  extensions?: ExtensionValues;
};
export type MaterialProcess = ProcessDraft & ProcessKey & {
  number?: string;
  status?: ProcessStatus;
  approvedByName?: string;
  approvedTime?: string;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
};
export type ProcessPatch = ProcessDraft & {
  newSteps?: ProcessRow[];
  newMaterials?: ProcessRow[];
  newCrafts?: ProcessRow[];
  deletedSteps?: Id[];
  deletedMaterials?: Id[];
  deletedCrafts?: Id[];
};
export type ProcessTransfer = ProcessKey & {
  fabricId: Id;
  fabricVersion: number;
  replace: boolean;
  targetId?: Id;
  targetVersion?: number;
};
export type ProcessQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  ownerKind: OwnerKind;
  ownerId?: Id;
  status?: ProcessStatus;
  extensionFilter?: string;
};
