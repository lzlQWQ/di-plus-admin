import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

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
  extensions?: Record<string, string[]>;
};
export interface DevelopmentHistory {
  operation: string;
  occurTime: string;
}
