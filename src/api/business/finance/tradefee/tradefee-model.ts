import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export interface FeeQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  number?: string;
  kind?: string;
  status?: string;
  extensionFilter?: string;
}
export interface FeeSource {
  sourceId: Id;
  sourceLineId?: Id;
  sourceVersion: number;
  sourceNumber: string;
  goods: string;
  quantity: string;
  price?: string;
}
export interface FeeRow extends Partial<FeeSource> {
  id: Id;
  version: number;
  number?: string;
  kind?: string;
  status?: string;
  declarePrice?: string;
  amount?: string;
  verified?: boolean;
  feeId?: Id;
  feeName?: string;
  feeAmount?: string;
  voucher?: string;
  remark?: string;
  reason?: string;
  expenseId?: Id;
  expenseNumber?: string;
  extensions?: Values;
}
export interface FeeReview {
  id: Id;
  version: number;
  reason?: string;
  partnerId?: Id;
  currencyId?: Id;
  subjectId?: Id;
  exchangeRate?: string;
}
export type FeePatch = Partial<FeeRow>;
export const kinds = ['出口发票', '进口费用', '费用申请'];
export const statuses = ['草稿', '已提交', '已审核', '已财审', '已确认', '已退回', '已作废'];
export const labels: Record<string, string> = {
  number: '单号',
  kind: '业务类型',
  status: '状态',
  sourceId: '出入库或车间检验来源',
  sourceNumber: '来源单号',
  sourceLineId: '出库货品行',
  goods: '货品或批次',
  quantity: '来源数量',
  price: '出库价',
  declarePrice: '申报价',
  amount: '开票金额',
  verified: '已核价',
  feeId: '费用项目',
  feeName: '费用名称',
  feeAmount: '费用金额',
  voucher: '凭证编号',
  remark: '事由',
  reason: '退回原因',
  expenseId: '关联异常费用',
  expenseNumber: '异常费用单号',
  createTime: '创建时间',
  updateTime: '更新时间',
};
export const actions = {
  submit: '提交',
  withdraw: '撤回',
  approve: '审核',
  unapprove: '撤审',
  confirm: '确认申请',
  unconfirm: '取消确认',
  reject: '退回',
  finance: '财审',
  unfinance: '取消财审',
  refresh: '刷新申报价',
  verify: '核价',
  convert: '转异常费用',
  void: '作废',
} as const;
export type Review = keyof typeof actions;

export function available(row: Partial<FeeRow>): Review[] {
  if (!row.kind || !row.status) return [];
  const invoice = row.kind === '出口发票';
  const convert: Review[] = row.feeId && !row.expenseId ? ['convert'] : [];
  switch (row.status) {
    case '草稿':
    case '已退回':
      if (invoice) return row.verified ? ['submit', 'refresh', 'void'] : ['verify', 'refresh', 'void'];
      return ['submit', 'void'];
    case '已提交':
      return ['withdraw', row.kind === '费用申请' ? 'confirm' : 'approve', 'reject'];
    case '已审核':
      return invoice ? ['unapprove', ...convert] : ['finance', 'unapprove', 'reject'];
    case '已确认':
      return ['unconfirm', ...convert];
    case '已财审':
      return ['unfinance', ...convert];
    default:
      return [];
  }
}

export function patch(draft: Partial<FeeRow>, old: FeeRow | undefined, write: (key: string) => boolean): FeePatch {
  const next: FeePatch = old ? { id: old.id, version: old.version } : {};
  if (!old && write('kind')) {
    next.kind = draft.kind;
    if (draft.sourceId && write('sourceId')) {
      next.sourceId = draft.sourceId;
      next.sourceVersion = draft.sourceVersion;
      if (draft.kind === '出口发票' && write('sourceLineId')) next.sourceLineId = draft.sourceLineId;
    }
  }
  for (const key of ['declarePrice', 'feeId', 'feeAmount', 'voucher', 'remark'] as const) {
    if (!write(key) || (key === 'declarePrice' && draft.kind !== '出口发票')) continue;
    const value = draft[key]?.trim() ?? '';
    if (value !== (old?.[key]?.trim() ?? '')) next[key] = value;
  }
  return next;
}
