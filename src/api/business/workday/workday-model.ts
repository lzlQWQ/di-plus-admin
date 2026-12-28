import type { Id } from '/@/types/id';

export type WorkdayKind = 'WORK' | 'REST' | 'HOLIDAY' | 'EXTRA';
export type Workday = {
  day: string;
  id?: Id;
  version?: number;
  weekYear?: number;
  weekNo?: number;
  monthWeek?: number;
  beginDate?: string;
  endDate?: string;
  kind?: WorkdayKind;
  remark?: string | null;
  createByName?: string;
  createTime?: string;
  updateByName?: string;
  updateTime?: string;
  extensions?: Record<string, string[]>;
};
export interface WorkdayChange {
  id: Id;
  version: number;
  kind?: WorkdayKind;
  remark?: string;
  extensions?: Record<string, string[]>;
}
export interface WorkdayQuery {
  yearMonth: string;
  extensionFilter?: string;
}
export interface Estimate {
  startDate: string;
  endDate: string;
}
