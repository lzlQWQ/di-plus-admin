import type { Id } from '/@/types/id';
import type { HoursStatus } from '/@/constants/business/workpay/hours/hours-const';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type HoursKey = { id: Id; version: number };
export type HoursValues = {
  taskName?: string;
  quantity?: number;
  startTime?: string;
  endTime?: string;
  manualHours?: string;
  regularHours?: string | null;
  overtimeHours?: string | null;
  price?: string;
  remark?: string;
  extensions?: Record<string, string[]>;
};
export type HoursInput = HoursValues & { employeeId?: Id; workDate?: string; planId?: Id; operationId?: Id; dispatchId?: Id };
export type HoursDraft = HoursInput & {
  status?: HoursStatus;
  number?: string;
  hours?: string;
  amount?: string;
  employeeName?: string;
  planNumber?: string;
  dispatchNumber?: string;
  operationName?: string;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
};
export type Hours = HoursKey & HoursDraft;
export type HoursQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: HoursStatus;
  employeeId?: Id;
  month?: string;
  extensionFilter?: string;
};
