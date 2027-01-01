import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { Status } from '/@/constants/business/annual/annual-const';

export type Kind = 'plan' | 'allocation';
export type Source = 'productYear' | 'seasonId' | 'seriesId' | 'middleId' | 'categoryId' | 'genderId' | 'waveId' | 'planId' | 'designerId';
export type Key = { id: Id; version: number };
export type Transition = 'approve' | 'unapprove' | 'void';
export type ClearKey = 'genderId' | 'waveId' | 'listingMonth' | 'tagPrice' | 'targetCost';
export type LineInput = {
  id?: Id;
  seriesId?: Id;
  middleId?: Id;
  categoryId?: Id;
  genderId?: Id;
  waveId?: Id;
  quantity?: number;
  listingMonth?: number;
  theme?: string;
  tagPrice?: string | number;
  targetCost?: string | number;
  quotaId?: Id;
  designerId?: Id;
  itemName?: string;
  projectName?: string;
  lineRemark?: string;
  clearKeys?: ClearKey[];
  rowExtensions?: Record<string, string[]>;
};
export type Line = LineInput & {
  seriesIdLabel?: string;
  middleIdLabel?: string;
  categoryIdLabel?: string;
  genderIdLabel?: string;
  waveIdLabel?: string;
  quotaIdLabel?: string;
  designerIdLabel?: string;
  styleId?: Id;
  styleIdLabel?: string;
  allocated?: number;
  remaining?: number;
  confirmed?: string[];
};
export type PlanInput = {
  name?: string;
  productYear?: number;
  seasonId?: Id;
  brand?: string;
  planId?: Id;
  planVersion?: number;
  remark?: string;
  removedIds?: Id[];
  extensions?: Record<string, string[]>;
  lines?: LineInput[];
  /** 仅在更新已保存原单且投递经工作簿确认的明细列时传递。 */
  rowImportRevision?: number;
};
export type Draft = Omit<PlanInput, 'lines'> & {
  number?: string;
  status?: Status;
  seasonIdLabel?: string;
  planIdLabel?: string;
  approvedTime?: string;
  createTime?: string;
  updateTime?: string;
  confirmed?: boolean;
  lines?: Line[];
};
export type Plan = Key & Draft;
export type PlanQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  productYear?: number;
  planId?: Id;
  status?: Status;
  extensionFilter?: string;
};
