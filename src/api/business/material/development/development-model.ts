import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { MaterialColor } from '/@/api/business/material/item/item-model';

export type DevelopmentStatus = 'DRAFT' | 'APPROVED' | 'CLOSED';
export interface DevelopmentQuery extends PageParamModel {
  name?: string;
  materialId?: Id;
  status?: DevelopmentStatus;
  extensionFilter?: string;
}
export interface DevelopmentKey {
  id: Id;
  version: number;
}
export type SourceField = 'name' | 'composition' | 'weight' | 'spec';
export interface DevelopmentSource extends Partial<Record<SourceField, string>> {
  materialId: Id;
  materialVersion: number;
  materialCode: string;
  materialName: string;
  specifications?: string[];
}
export interface TemporaryQuery extends PageParamModel {
  keyword?: string;
  includeTransferred?: boolean;
}
export type DevelopmentColor = Pick<MaterialColor, 'code' | 'name'> & { sortOrder?: number };
export interface TemporaryInput {
  name: string;
  categoryId: Id;
  purchaseUnitId: Id;
  processUnitId: Id;
  spec?: string;
  composition?: string;
  gramWeight?: string;
  fabricWidth?: string;
  colors?: DevelopmentColor[];
  costPrice?: string;
}
export interface TemporaryVO extends Partial<TemporaryInput>, DevelopmentKey {
  temporaryCode?: string;
  temporaryEditable?: boolean;
}
export type TemporaryPatch = { [K in keyof TemporaryInput]?: TemporaryInput[K] | null };
export type Dimension = 'QUALITY' | 'COLOR' | 'PRICE';
export type Decision = 'lineApprove' | 'lineReject' | 'archive';
export type ReviewState = 'PENDING' | 'APPROVED' | 'REJECTED';
type Extensions = Record<string, string[]>;
export interface DevelopmentLine extends Partial<DevelopmentKey>, Partial<TemporaryInput> {
  temporaryId: Id;
  temporaryVersion: number;
  temporaryCode?: string;
  temporaryEditable?: boolean;
  qualityState?: ReviewState;
  qualityReason?: string;
  qualityAvailable?: boolean;
  qualityByName?: string;
  qualityTime?: string;
  colorState?: ReviewState;
  colorReason?: string;
  colorByName?: string;
  colorTime?: string;
  priceState?: ReviewState;
  priceReason?: string;
  priceByName?: string;
  priceTime?: string;
  archived?: boolean;
  archiveAvailable?: boolean;
  materialId?: Id;
  materialCode?: string;
  materialName?: string;
  rowExtensions?: Extensions;
}
export type DevelopmentLineInput = (DevelopmentKey | Pick<DevelopmentLine, 'temporaryId' | 'temporaryVersion'>) & { rowExtensions?: Extensions };
export type DevelopmentReview = DevelopmentKey & { lines: DevelopmentKey[]; dimensions: Dimension[]; reason?: string };
export type DevelopmentArchive = DevelopmentKey & { lines: (DevelopmentKey & { extensions?: Extensions })[] };
export interface DevelopmentInput {
  name?: string;
  fillDate?: string;
  materialId?: Id;
  composition?: string;
  spec?: string;
  yarnCount?: string;
  density?: string;
  weight?: string;
  technique?: string;
  demand?: string;
  remark?: string;
}
export interface DevelopmentVO extends DevelopmentInput, DevelopmentKey {
  lines?: DevelopmentLine[];
  revokeAllowed?: boolean;
  number?: string;
  status?: DevelopmentStatus;
  materialCode?: string;
  materialName?: string;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Record<string, string[]>;
}
export type DevelopmentPatch = { [K in keyof DevelopmentInput]?: DevelopmentInput[K] | null } & {
  materialVersion?: number;
  lines?: DevelopmentLineInput[];
  extensions?: Record<string, string[]>;
};
export interface DevelopmentHistory {
  operation: string;
  occurTime: string;
}
