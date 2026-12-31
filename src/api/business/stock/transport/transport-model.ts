import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { kinds, states, sources } from '/@/constants/business/stock/transport/transport-const';
/** 仅由来源服务按权限投影的关联键，不是装运单写入参数。 */
export interface SourceKeys {
  sourceParentId?: Id;
  sourceParentKind?: 'fabricPurchase' | 'accessoryPurchase';
  itemId?: Id;
  skuId?: Id;
  saleId?: Id;
  saleNumber?: string;
}
export interface Candidate extends SourceKeys {
  value: Id;
  label: string;
  available?: string;
  /** 只用于新增行建议量，已扣减当前可见同类任务，含本单。 */
  visibleRemaining?: string;
}
export interface Line extends SourceKeys {
  id?: Id;
  rowKey?: string;
  sourceType?: keyof typeof sources;
  sourceId?: Id;
  sourceLabel?: string;
  quantity?: string | null;
  capacity?: number | null;
  boxes?: number;
  lineRemark?: string;
  rowExtensions?: Values;
}
export interface DocumentRow {
  id?: Id;
  version?: number;
  kind?: keyof typeof kinds;
  number?: string;
  status?: keyof typeof states;
  date?: string | null;
  warehouseId?: Id;
  warehouseName?: string;
  destination?: string;
  reference?: string;
  crew?: string;
  stockDocumentId?: Id;
  stockDocumentNumber?: string;
  fileId?: Id;
  file?: UploadPreviewFile;
  remark?: string;
  lines?: Line[];
  extensions?: Values;
}
export type Persisted = DocumentRow & { id: Id; version: number };
