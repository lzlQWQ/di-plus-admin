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
  inheritHours?: boolean;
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

/** 所选班组的日人力预览区间，首尾均含。 */
export interface CapacityPeriod {
  teamId: Id;
  startDate: string;
  endDate: string;
}

/** 预览实际保存值。只在继承预览时读取班组标准。 */
export type CapacitySource = Required<
  Pick<PersonnelRow, 'id' | 'version' | 'workDate' | 'people' | 'hours' | 'inheritHours' | 'extraPeople' | 'extraHours' | 'personHours'>
> & {
  teamVersion: number;
  teamHours?: string;
};

export interface CapacityApply {
  teamId: Id;
  teamVersion: number;
  days: Pick<CapacitySource, 'id' | 'version'>[];
}

/** 一行工序评定。主键与工序主键均为跨端字符串，零分是有效评定。 */
export interface EmployeeSkillLine {
  id?: Id;
  version?: number;
  skillOperationId?: Id;
  operationName?: string;
  operationLevel?: number;
  rowExtensions?: Record<string, string[]>;
}

export interface EmployeeSkills {
  id: Id;
  version: number;
  revision: number;
  employeeName: string;
  operationSkills: EmployeeSkillLine[];
}

export interface SkillWrite {
  employeeId: Id;
  version: number;
  revision: number;
  operationSkills: Omit<EmployeeSkillLine, 'operationName'>[];
}

export interface SkillRemoval {
  employeeId: Id;
  version: number;
  revision: number;
  rowId: Id;
  rowVersion: number;
}

/** 关联和解除均新增一条历史，旧等级文字保持独立。 */
export interface GradeAssignment {
  id: Id;
  gradeId: Id;
  gradeVersion: number;
  gradeCode: string;
  gradeName: string;
  gradeDate: string;
  assigned: boolean;
  gradeSalary?: string | null;
}

export interface EmployeeGrades {
  id: Id;
  version: number;
  employeeName: string;
  gradeAssignments: GradeAssignment[];
}

export interface GradeChange {
  employeeId: Id;
  version: number;
  gradeId: Id;
  gradeVersion: number;
  gradeDate: string;
}
