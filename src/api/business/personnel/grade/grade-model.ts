import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type PersonnelGradeKey = { id: Id; version: number };
export type PersonnelGradeInput = {
  code?: string;
  name?: string;
  salary?: string | null;
  complement?: number | null;
  sortOrder?: number | null;
  remark?: string;
  extensions?: Record<string, string[]>;
};
export type PersonnelGrade = PersonnelGradeKey & PersonnelGradeInput & {
  enabled?: boolean;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
};
export type PersonnelGradeQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  enabled?: boolean;
  extensionFilter?: string;
};
