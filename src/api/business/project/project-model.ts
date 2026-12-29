import type { Values } from '/@/components/business/design/page-design';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Kind = 'design' | 'bid';
export type Row = {
  id?: string;
  styleId?: string;
  materialId?: string;
  materialIdLabel?: string;
  styleIdLabel?: string;
  targetId?: string;
  targetIdLabel?: string;
  itemName?: string;
  quantity?: number;
  rowExtensions?: Values;
  [key: string]: unknown;
};
export type Project = {
  id: string;
  version: number;
  name?: string;
  number?: string;
  status?: string;
  dueDate?: string;
  customerId?: string;
  employeeId?: string;
  remark?: string;
  opinion?: string;
  fileId?: string;
  attachment?: UploadPreviewFile;
  passed?: boolean;
  extensions?: Values;
  lines?: Row[];
  [key: string]: unknown;
};
export type ProjectQuery = HeaderQuery & { pageNum: number; pageSize: number; name?: string; status?: string; extensionFilter?: string };

export const labels: Record<string, string> = {
  number: '单号',
  name: '名称',
  status: '状态',
  dueDate: '截止日期',
  customerId: '客户',
  employeeId: '负责人',
  fileId: '项目附件',
  remark: '备注',
  opinion: '最近意见',
  passed: '结果',
  createTime: '创建时间',
  updateTime: '更新时间',
  lines: '明细',
  itemName: '款名',
  styleId: '款号',
  color: '颜色',
  size: '尺码',
  quantity: '件数',
  materialId: '报价用料',
  consumption: '单件用量',
  price: '材料单价',
  bidPrice: '投标单价',
  amount: '投标金额',
  lineRemark: '要求',
  targetId: '关联单据',
};
export const stages: Record<string, string> = {
  DRAFT: '草稿',
  PENDING: '待审核',
  APPROVED: '已审核',
  TRANSFERRED: '已转单',
  FINISHED: '已打样',
  REVIEWED: '已评审',
  SUBMITTED: '已投标',
  AWARDED: '已登记结果',
  ARCHIVED: '已归档',
  CANCELLED: '已作废',
};
export const operations: Record<string, string> = {
  submit: '提交',
  withdraw: '撤回',
  approve: '审核',
  reject: '驳回',
  revoke: '撤审',
  item: '生成缺少的款号',
  transfer: '转单',
  reverse: '撤销转单',
  finish: '完成打样',
  review: '样衣评审',
  confirm: '确认投标',
  award: '登记结果',
  archive: '归档',
  unarchive: '撤销归档',
  cancel: '作废',
};
export function available(kind: Kind, status?: string): string[] {
  switch (status) {
    case 'DRAFT':
      return ['submit', 'cancel'];
    case 'PENDING':
      return ['withdraw', 'approve', 'reject'];
    case 'APPROVED':
      return ['item', 'transfer', 'revoke'];
    case 'TRANSFERRED':
      return [kind === 'design' ? 'finish' : 'confirm', 'reverse'];
    case 'FINISHED':
      return kind === 'design' ? ['review', 'revoke'] : [];
    case 'REVIEWED':
      return kind === 'design' ? ['revoke'] : [];
    case 'SUBMITTED':
      return kind === 'bid' ? ['award', 'revoke'] : [];
    case 'AWARDED':
      return kind === 'bid' ? ['archive', 'revoke'] : [];
    case 'ARCHIVED':
      return kind === 'bid' ? ['unarchive'] : [];
    default:
      return [];
  }
}

export const headers = ['name', 'customerId', 'employeeId', 'dueDate', 'remark', 'fileId'];
export const columns = (kind: Kind) => [
  'itemName',
  'styleId',
  ...(kind === 'design' ? ['color', 'size'] : ['materialId', 'consumption', 'price', 'bidPrice']),
  'quantity',
  'lineRemark',
];
export function patch(row: Row, old: Row | undefined, keys: string[], write: (key: string) => boolean) {
  const changes: Row = {};
  for (const key of keys.filter(write)) {
    const value = row[key] ?? null;
    if (value !== (old?.[key] ?? null)) changes[key] = value;
  }
  if (old?.id) changes.id = old.id;
  return changes;
}
