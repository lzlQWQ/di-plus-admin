import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { kinds, states, sources } from '/@/constants/business/stock/transport/transport-const';
export interface Candidate {
  value: Id;
  label: string;
  available?: string;
}
export interface Line {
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
  stockDocumentNumber?: string;
  fileId?: Id;
  file?: UploadPreviewFile;
  remark?: string;
  lines?: Line[];
  extensions?: Values;
}
export type Persisted = DocumentRow & { id: Id; version: number };
