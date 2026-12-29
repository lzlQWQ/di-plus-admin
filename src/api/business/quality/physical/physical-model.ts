import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

export const resource = 'qualityPhysical';
export const sources = {
  FabricPurchase: '面料采购明细',
  AccessoryPurchase: '辅料采购明细',
  FabricDelivery: '面料送货',
  AccessoryDelivery: '辅料送货',
  FabricQuality: '面料检验',
  AccessoryQuality: '辅料检验',
  Inbound: '采购入库',
  MpsLine: '成品制单配码',
  OrderColor: '生产订单色行',
};
export const states = {
  WAIT: '待转',
  RETURNED: '已退回',
  CLOSED: '已关闭',
  DRAFT: '待检测',
  SUBMITTED: '已提交',
  APPROVED: '已审核',
  VOID: '已作废',
};
export const actions = {
  generate: '转物测',
  close: '关闭待转',
  reopen: '反关闭',
  reject: '退回待转',
  restore: '撤销退回',
  submit: '提交',
  withdraw: '撤交',
  approve: '审核',
  unapprove: '反审',
  count: '预缩盘点',
  cancelCount: '解除盘点',
  void: '作废',
};
export type Source = keyof typeof sources;
export type State = keyof typeof states;
export type Operation = keyof typeof actions;
export const moves: Record<State, Operation[]> = {
  WAIT: ['generate', 'reject', 'close', 'void'],
  CLOSED: ['reopen', 'void'],
  RETURNED: ['restore', 'void'],
  DRAFT: ['submit', 'approve', 'void'],
  SUBMITTED: ['withdraw', 'approve'],
  APPROVED: ['unapprove', 'count', 'cancelCount'],
  VOID: [],
};
export interface Query extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  sourceType?: Source;
  sourceId?: Id;
  keyword?: string;
  status?: State;
  extensionFilter?: string;
}
export interface Candidate {
  sourceId: Id;
  sourceVersion: number;
  sourceNumber: string;
}
export interface TestLine {
  rowKey?: Id;
  id?: Id;
  localKey?: string;
  testName?: string;
  lowerLimit?: string | null;
  upperLimit?: string | null;
  measured?: string | null;
  reportImages?: UploadPreviewFile[];
  passed?: boolean;
  rowExtensions?: Values;
}
export interface Physical {
  id: Id;
  version: number;
  number?: string;
  sourceType: Source;
  sourceId: Id;
  sourceNumber: string;
  status?: State;
  remark?: string;
  tests?: TestLine[];
  passed?: boolean;
  countId?: Id;
  countNumber?: string;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Values;
}
export interface Action {
  id: Id;
  version: number;
  barcode?: string;
  actualQty?: string;
}
export function allowedMoves(row?: Physical) {
  if (!row?.status) return [];
  return moves[row.status].filter((key) => {
    if (key === 'count') return row.sourceType === 'Inbound' && !row.countId;
    if (key === 'cancelCount') return !!row.countId;
    return key !== 'unapprove' || !row.countId;
  });
}
export const values = ['testName', 'lowerLimit', 'upperLimit', 'measured'] as const;
export function patchLine(row: TestLine, old: TestLine | undefined, write: (key: string, isNew: boolean) => boolean) {
  const patch: Record<string, unknown> = row.rowKey ? { rowKey: row.rowKey } : {};
  for (const key of values) {
    const next = row[key]?.trim() ?? '';
    if (write(key, !row.rowKey) && next !== (old?.[key]?.trim() ?? '')) patch[key] = next;
  }
  if (write('reportImages', !row.rowKey)) {
    const ids = (row.reportImages ?? []).map((file) => file.id);
    if (ids.join(',') !== (old?.reportImages ?? []).map((file) => file.id).join(',')) patch.reportImages = ids;
  }
  return patch;
}
