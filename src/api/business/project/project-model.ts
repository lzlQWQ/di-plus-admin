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
  series?: string;
  designerId?: string;
  designerIdLabel?: string;
  quantity?: number;
  passed?: boolean;
  opinion?: string;
  rowExtensions?: Values;
  orderPrice?: string;
  orderAmount?: string;
  [key: string]: unknown;
};
export type DepositReturn = {
  position: number;
  amount: string;
  returnDate: string;
  attachment?: UploadPreviewFile;
  reversed: boolean;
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
  specialReason?: string;
  closingRequired?: boolean;
  depositAmount?: string;
  contractNo?: string;
  deliveryDate?: string;
  contractAmount?: string;
  depositReturns?: DepositReturn[];
  returnedAmount?: string;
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
  specialReason: '立项特批原因',
  closingRequired: '要求归档前结算',
  depositAmount: '投标保证金',
  orderPrice: '合同单价',
  orderAmount: '标段合同金额',
  passed: '结果',
  createTime: '创建时间',
  updateTime: '更新时间',
  lines: '明细',
  itemName: '款名',
  designerId: '设计师',
  series: '企划系列',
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
  special: '立项特批',
  contract: '登记中标合同',
  deposit: '登记保证金退回',
  reverseDeposit: '撤销保证金退回',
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
      return kind === 'bid' ? ['withdraw', 'approve', 'special', 'reject'] : ['withdraw', 'approve', 'reject'];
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
      return kind === 'bid' ? ['contract', 'deposit', 'reverseDeposit', 'archive', 'revoke'] : [];
    case 'ARCHIVED':
      return kind === 'bid' ? ['unarchive'] : [];
    default:
      return [];
  }
}

export const headers = ['name', 'customerId', 'employeeId', 'dueDate', 'remark', 'fileId'];

/** 只向结果登记接口发送原行键、结果和说明，避免带回报价及其他只读字段。 */
export function awardPayload(rows: Row[]) {
  if (!rows.length || rows.some((row) => !row.id || typeof row.passed !== 'boolean')) return undefined;
  return rows.map((row) => ({ id: row.id, passed: row.passed, opinion: row.opinion?.trim() || undefined }));
}

export function bidResult(project: Partial<Project>) {
  if (project.passed == null) return '—';
  if (!project.passed) return '未中标';
  if (!project.lines?.length) return '有中标标段';
  return project.lines.some((row) => row.passed === false) ? '部分中标' : '全部中标';
}

export function contractLines(project: Partial<Project>) {
  if (!project.passed) return [];
  return (project.lines ?? []).filter((row) => row.id && row.passed === true);
}

/** 用设计师主键合组，同名人员不混算。未获授权的设计师不返回姓名或主键。 */
export function allocationTree(lines: Row[], byDesigner: boolean) {
  const parents = new Map<string, { title: string; rows: Row[]; children: Map<string, { title: string; rows: Row[] }> }>();
  lines.forEach((row) => {
    const series = { key: row.series || '', title: row.series || '未分配' };
    const designer = { key: row.designerId || '', title: row.designerIdLabel || (row.series ? '设计师不可见' : '未分配') };
    const [first, second] = byDesigner ? [designer, series] : [series, designer];
    const parent = parents.get(first.key) ?? { title: first.title, rows: [] as Row[], children: new Map<string, { title: string; rows: Row[] }>() };
    const group = parent.children.get(second.key) ?? { title: second.title, rows: [] as Row[] };
    parent.rows.push(row);
    group.rows.push(row);
    parent.children.set(second.key, group);
    parents.set(first.key, parent);
  });
  return [...parents.entries()].map(([key, parent]) => ({
    key: JSON.stringify([key]),
    title: parent.title + '（' + parent.rows.length + '）',
    rows: parent.rows,
    children: [...parent.children.entries()].map(([leaf, group]) => ({
      key: JSON.stringify([key, leaf]),
      title: group.title + '（' + group.rows.length + '）',
      rows: group.rows,
    })),
  }));
}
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
