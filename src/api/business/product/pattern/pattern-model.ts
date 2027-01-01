import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { Values } from '/@/components/business/design/page-design';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

export type PatternResource = 'productPattern' | 'productCraftBank';
export type Group = 'actions' | 'sizes';
export type Line = { id?: Id; localKey?: string; rowExtensions?: Values; nodeApproved?: boolean } & Partial<
  Record<
    | 'sizeName'
    | 'partName'
    | 'measurement'
    | 'ratio'
    | 'sequence'
    | 'node'
    | 'operation'
    | 'motion'
    | 'frequency'
    | 'seconds'
    | 'rate'
    | 'rateUnit'
    | 'standardSeconds'
    | 'price',
    string
  >
>;
export interface PatternData {
  id?: Id;
  version?: number;
  name?: string;
  category?: string;
  remark?: string;
  patternCode?: string;
  revision?: string;
  shape?: string;
  itemId?: Id;
  itemCode?: string;
  bankId?: Id;
  bankName?: string;
  paperId?: Id;
  paper?: UploadPreviewFile;
  number?: string;
  approved?: boolean;
  ieApproved?: boolean;
  totalSeconds?: string;
  totalPrice?: string;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
  actions?: Line[];
  sizes?: Line[];
  extensions?: Values;
}
export type PatternVO = PatternData & { id: Id; version: number };
export type PatternQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  approved?: boolean;
  patternCode?: string;
  itemId?: Id;
  bankId?: Id;
  extensionFilter?: string;
};
export type Command = 'approve' | 'unapprove' | 'approveIe' | 'unapproveIe' | 'applyBank' | 'copy';
export type CommandInput = { id: Id; version: number; name?: string; revision?: string; bankId?: Id; bankVersion?: number };
export type NodeInput = Pick<PatternVO, 'id' | 'version'> & { lineId: Id };

/** 明确选择原动作和目标原行，禁止夹带工时、工价、动态列或审批状态。 */
export type CopyIeInput = Pick<PatternVO, 'id' | 'version'> & {
  sourceId: Id;
  sourceVersion: number;
  lineIds: Id[];
  replace: boolean;
  targetLineIds: Id[];
};

/** sizeRatios 使用款码真实主键。尚未登记的行没有系数键，也不会预先持久化。 */
export interface SizeRatioRow {
  id?: Id;
  itemSizeId: Id;
  itemSizeVersion: number;
  sizeCode: string;
  sizeName: string;
  disabled: boolean;
  coefficient?: string | null;
  rowExtensions?: Values;
}
export interface SizeRatioDetail {
  id: Id;
  version: number;
  itemId: Id;
  itemVersion: number;
  itemCode: string;
  patternCode: string;
  revision: string;
  approved: boolean;
  ieApproved: boolean;
  total?: string;
  rows: SizeRatioRow[];
}
export type RatioChange = Pick<SizeRatioRow, 'itemSizeId' | 'itemSizeVersion' | 'rowExtensions'> &
  ({ remove: true; coefficient?: never } | { remove: false; coefficient: string });
export type RatioVersions = Pick<SizeRatioDetail, 'version' | 'itemVersion'>;
export type SizeRatioInput = RatioVersions & { rows: RatioChange[] };
export type RatioImport = Record<'itemCode' | 'patternCode' | 'revision' | 'sizeCode' | 'coefficient' | 'total', string>;
