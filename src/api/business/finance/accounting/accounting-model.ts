import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';

export const pages = {
  book: { title: '财务账套', resource: 'financeBook', table: TABLE_ID_CONST.BUSINESS.ACCOUNTING_BOOK },
  template: { title: '制证模板', resource: 'financeTemplate', table: TABLE_ID_CONST.BUSINESS.ACCOUNTING_TEMPLATE },
  voucher: { title: '记账凭证', resource: 'financeVoucher', table: TABLE_ID_CONST.BUSINESS.ACCOUNTING_VOUCHER },
} as const;
export type Kind = keyof typeof pages;
export type Save = 'add' | 'update' | 'generate' | 'external';
export type Query = HeaderQuery & { pageNum: number; pageSize: number; keyword?: string; status?: string; extensionFilter?: string };
export type Line = {
  id?: Id;
  key?: string;
  subjectId?: Id;
  subjectName?: string;
  debit?: string;
  credit?: string;
  memo?: string;
  rowExtensions?: Values;
};
export type Entry = {
  id: Id;
  version: number;
  name?: string;
  number?: string;
  status?: string;
  date?: string;
  bookId?: Id;
  bookName?: string;
  /** 仅供草稿详情判断是否可换账套，不提交或推断来源编号。 */
  bookLocked?: boolean;
  debitId?: Id;
  debitName?: string;
  creditId?: Id;
  creditName?: string;
  adjustmentId?: Id;
  adjustmentName?: string;
  sourceNumbers?: string[];
  /** 授权详情返回的原单头主键，与 sourceNumbers 按序对应。不能从单号反推。 */
  readonly sourceDocumentIds?: Id[];
  sources?: Pick<Origin, 'id' | 'version'>[];
  sourceType?: string;
  sourceId?: Id;
  sourceNumber?: string;
  templateId?: Id;
  templateName?: string;
  sourceVersion?: number;
  templateVersion?: number;
  remark?: string;
  externalNo?: string;
  amount?: string;
  attempts?: number;
  failure?: string;
  extensions?: Values;
  lines?: Line[];
};
export type Subject = { id: Id; version: number; number: string; name: string; parentId?: Id };
export type Origin = {
  id: Id;
  version: number;
  number?: string;
  name?: string;
  date?: string;
  amount?: string;
  baseAmount?: string;
  sourceType?: string;
};
export const sourceNames: Record<string, string> = {
  payableopening: '应付期初',
  payableadjust: '应付调账',
  payableexpense: '应付异常费用',
  payablestatement: '应付对账',
  payout: '付款单',
  prepayment: '预付款单',
  receivableopening: '应收期初',
  receivableadjust: '应收调账',
  receivableexpense: '应收异常费用',
  receivablestatement: '应收对账',
  receipt: '收款单',
  advance: '预收款单',
  costshare: '制造成本分摊',
};
export const labels: Record<string, string> = {
  number: '编号',
  status: '状态',
  name: '名称',
  date: '记账日期',
  bookId: '账套',
  sourceType: '来源类型',
  sourceId: '来源单据',
  templateId: '制证模板',
  externalNo: '外来凭证号',
  debitId: '借方科目',
  creditId: '贷方科目',
  adjustmentId: '调价差额科目',
  sources: '合并原单',
  subjectId: '科目',
  debit: '借方',
  credit: '贷方',
  memo: '分录摘要',
  remark: '摘要',
  amount: '本币合计',
  attempts: '模拟上传次数',
  failure: '失败原因',
  lines: '分录',
  createTime: '创建时间',
  updateTime: '更新时间',
};
export const states: Record<string, string> = {
  DRAFT: '草稿',
  APPROVED: '已审核',
  VOID: '已作废',
  FAILED: '模拟失败',
  UPLOADED: '模拟已上传',
  DISABLED: '停用',
  ENABLED: '启用',
};
export const actions: Record<string, string> = {
  approve: '审核',
  unapprove: '反审核',
  batchApprove: '批量审核',
  batchUnapprove: '批量反审核',
  void: '作废',
  upload: '模拟上传',
  retry: '重试模拟上传',
  withdraw: '撤销模拟上传',
  enable: '启用',
  disable: '停用',
};
export const allowed: Record<string, string[]> = {
  DRAFT: ['approve', 'batchApprove', 'void'],
  APPROVED: ['unapprove', 'batchUnapprove', 'upload'],
  FAILED: ['retry', 'withdraw'],
  UPLOADED: ['withdraw'],
  DISABLED: ['enable'],
  ENABLED: ['disable'],
};

/** 以服务端的绑定状态为准。旧版详情未声明可换账套时，保留已有外来号的防重限制。 */
export function bookLockReason(mode: Save, original?: Entry) {
  if (mode === 'generate' || original?.templateId) return '账套由制证模板确定。';
  if (original?.bookLocked || (original?.bookLocked == null && original?.externalNo)) return '此凭证已绑定账套，不能直接更换。';
  return '';
}

export function sourceIssue(selected: Origin[], next: Origin) {
  if (!next.number || !next.date) return '请核对原单编号和业务日期查看权';
  if (selected.some((item) => item.id === next.id)) return '原单已经选入';
  if (selected.length >= 100) return '一次至多选择 100 张原单';
  if (selected.length && selected[0].date !== next.date) return '合并制证须选择同一业务日期的原单';
  return '';
}

export function sourcePayload(rows: Origin[]): Partial<Entry> {
  if (rows.length === 1) return { sourceId: rows[0].id, sourceVersion: rows[0].version };
  return { sources: rows.map(({ id, version }) => ({ id, version })) };
}

export function linePatch(lines: Line[], previous: Line[], writable: (key: string) => boolean) {
  const old = new Map(previous.map((row) => [row.id, row]));
  return lines.map((row) => {
    const before = old.get(row.id);
    const patch: Line = row.id ? { id: row.id } : {};
    for (const key of ['subjectId', 'debit', 'credit', 'memo'] as const) {
      if (writable(key) && row[key] !== before?.[key]) patch[key] = row[key] ?? (key === 'memo' ? '' : '0');
    }
    return patch;
  });
}

export function subjectTree(rows: Subject[]) {
  const children = new Map<Id | undefined, Subject[]>();
  for (const row of rows) children.set(row.parentId, [...(children.get(row.parentId) ?? []), row]);
  const result: (Subject & { depth: number })[] = [];
  const visited = new Set<Id>();
  const ids = new Set(rows.map((row) => row.id));
  function visit(row: Subject, depth: number) {
    if (visited.has(row.id)) return;
    visited.add(row.id);
    result.push({ ...row, depth });
    for (const child of children.get(row.id) ?? []) visit(child, depth + 1);
  }
  for (const row of rows) if (!row.parentId || !ids.has(row.parentId)) visit(row, 0);
  return result;
}
