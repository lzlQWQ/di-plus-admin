import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Kind = 'DISPATCH' | 'CUT' | 'QUALITY' | 'TEMP' | 'HOURS' | 'TIMED';
export type Status = 'DRAFT' | 'APPROVED' | 'POSTED' | 'VOID';
export type Action = 'approve' | 'revoke' | 'post' | 'reverse' | 'void';
export interface Item {
  id?: string;
  kind?: Kind;
  sourceId?: string;
  // 新计时工单只提交选单版本，工价与工时由原单锁定。
  sourceVersion?: number;
  // 仅供裁床计件读取父计划资料，提交仍只使用工票 sourceId。
  cuttingPlanId?: string;
  sourceNumber?: string;
  processName?: string;
  quantity?: string;
  price?: string;
  itemAmount?: string;
  rowExtensions?: Values;
}
export interface Sheet {
  id?: string;
  version?: number;
  status?: Status;
  number?: string;
  employeeId?: string;
  employeeName?: string;
  month?: string;
  includeReward?: boolean;
  remark?: string;
  amount?: string;
  baseAmount?: string;
  reward?: string;
  createTime?: string;
  updateTime?: string;
  items?: Item[];
  extensions?: Values;
}
export type Saved = Sheet & { id: string; version: number };
export type History = Pick<Item, 'price'> & {
  operation: string;
  occurTime: string;
  itemId?: string;
  previousPrice?: string;
  reason?: string;
  amount?: string;
};
export type Query = HeaderQuery & { pageNum: number; pageSize: number; month?: string; number?: string; status?: Status; extensionFilter?: string };
