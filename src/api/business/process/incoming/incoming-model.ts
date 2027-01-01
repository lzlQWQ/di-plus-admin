import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type ProcessIncomingKey = { id: Id; version: number };
export type ProcessIncomingInput = {
  code?: string;
  name?: string;
  remark?: string;
  extensions?: Record<string, string[]>;
};
export type ProcessIncoming = ProcessIncomingKey & ProcessIncomingInput & {
  enabled?: boolean;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
};
export type ProcessIncomingQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  enabled?: boolean;
  extensionFilter?: string;
};
