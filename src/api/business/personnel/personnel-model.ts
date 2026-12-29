import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

export interface PersonnelQuery extends PageParamModel {
  keyword?: string;
  teamId?: Id;
  extensionFilter?: string;
  ranking?: boolean;
}
export type Cell = string | number | boolean | null | undefined | number[];
export type Payload = Record<string, Cell> & { id?: Id; version?: number };
export interface PersonnelRow {
  id: Id;
  version: number;
  teamName?: string;
  history?: string[];
  extensions?: Record<string, string[]>;
  createTime?: string;
  updateTime?: string;
  createByName?: string;
  updateByName?: string;
  code?: string;
  name?: string;
  teamId?: Id;
  positionName?: string;
  hireDate?: string;
  leaveDate?: string;
  grade?: string;
  skills?: string;
  qualityScore?: number;
  speedScore?: number;
  skillScore?: number;
  totalScore?: number;
  remark?: string;
  people?: number;
  hours?: string;
  specialty?: string;
  production?: boolean;
  outsourced?: boolean;
  scheduled?: boolean;
  disabled?: boolean;
  workDate?: string;
  extraPeople?: number;
  extraHours?: string;
  targetQty?: number;
  personHours?: string;
}
