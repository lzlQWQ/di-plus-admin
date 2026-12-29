import type { Id } from '/@/types/id';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Action = 'assign' | 'confirm' | 'result' | 'reverse' | 'void';
export type Stage = 'DRAFT' | 'ASSIGNED' | 'CONFIRMED' | 'RESULT' | 'VOID';
export interface Workshop {
  id: Id;
  version: number;
  inspectorName?: string;
  projectId?: Id;
  projectLineId?: Id;
  projectVersion?: number;
  projectNumber?: string;
  materialName?: string;
  taskImages?: string;
  confirmImages?: string;
  resultImages?: string;
  taskFiles?: UploadPreviewFile[];
  confirmFiles?: UploadPreviewFile[];
  resultFiles?: UploadPreviewFile[];
  extensions?: Values;
  number?: string;
  status?: Stage;
  dispatchId?: Id;
  dispatchNo?: string;
  mpsId?: Id;
  mpsNo?: string;
  itemCode?: string;
  color?: string;
  sizeName?: string;
  processName?: string;
  inspectorId?: Id;
  inspectionQty?: string;
  badQty?: string;
  acceptedQty?: string;
  defect?: string;
  remark?: string;
  createTime?: string;
  updateTime?: string;
  repairedQty?: string;
}

export interface Query extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: string;
  mpsId?: Id;
  itemCode?: string;
  color?: string;
  extensionFilter?: string;
  grouped?: boolean;
  project?: boolean;
}
export type Change = Pick<Workshop, 'id' | 'version' | 'badQty' | 'defect' | 'confirmImages' | 'resultImages'>;
export type Summary = Pick<
  Workshop,
  'mpsId' | 'mpsNo' | 'itemCode' | 'color' | 'sizeName' | 'inspectionQty' | 'acceptedQty' | 'badQty' | 'repairedQty'
>;
