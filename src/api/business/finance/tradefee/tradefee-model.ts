import Decimal from 'decimal.js';
import { compareNumber, displayDecimal } from '/@/lib/decimal';
import type { Id } from '/@/types/id';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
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
  unit?: string;
  customerId?: Id;
  customerName?: string;
  currencyCode?: string;
}
export interface InvoiceItem extends FeeSource {
  declarePrice?: string;
  amount?: string;
  remark?: string;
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
  attachments?: UploadPreviewFile[];
  sourceLineIds?: Id[];
  invoiceLines?: FeeSource[];
  itemized?: boolean;
  invoiceItems?: InvoiceItem[];
  voyage?: string;
  departurePortId?: Id;
  departurePortName?: string;
  arrivalPortId?: Id;
  arrivalPortName?: string;
  volume?: string;
  totalVolume?: string;
  allocationNumber?: string;
  allocationTotal?: string;
  allocations?: (FeeSource & { volume?: string })[];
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
type InvoiceItemPatch = Pick<InvoiceItem, 'sourceLineId' | 'declarePrice' | 'remark'> &
  Partial<Pick<FeeSource, 'sourceId' | 'sourceVersion' | 'currencyCode'>>;
export type FeePatch = Omit<Partial<FeeRow>, 'attachments' | 'allocations' | 'invoiceItems' | 'itemized'> & {
  attachments?: Id[];
  allocations?: { sourceId: Id; sourceVersion: number; volume?: string }[];
  invoiceItems?: InvoiceItemPatch[];
};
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
  attachments: '凭据附件',
  voyage: '船名航次或航班',
  departurePortId: '起运港',
  arrivalPortId: '到达港',
  allocationNumber: '分摊批号',
  volume: '本批体积（立方米）',
  totalVolume: '总体积（立方米）',
  allocationTotal: '分摊前总额',
  allocations: '分摊批次',
  invoiceLines: '合票货品',
  invoiceItems: '分行计价明细',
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

// 与服务端按入库键升序累计计费一致。只读试算值不参与提交。
const AllocationDecimal = Decimal.clone({ precision: 48, rounding: Decimal.ROUND_HALF_UP });
export function combinedQuantity(items: FeeSource[]) {
  return items.reduce((sum, row) => sum.plus(row.quantity), new AllocationDecimal(0)).toFixed();
}

export function previewAllocation(draft: Partial<FeeRow>) {
  const result = new Map<Id, string>();
  const rows = draft.allocations;
  if (!rows || rows.length < 2 || !draft.feeAmount || !/^\d{1,12}(?:\.\d{1,2})?$/.test(draft.feeAmount)) return result;
  if (rows.some((row) => !row.volume || !/^\d{1,12}(?:\.\d{1,6})?$/.test(row.volume) || !/[1-9]/.test(row.volume))) return result;
  const ordered = [...rows].sort((a, b) => a.sourceId.length - b.sourceId.length || a.sourceId.localeCompare(b.sourceId));
  const volume = ordered.reduce((sum, row) => sum.plus(row.volume!), new AllocationDecimal(0));
  let cumulative = new AllocationDecimal(0);
  let allocated = new AllocationDecimal(0);
  for (const row of ordered) {
    cumulative = cumulative.plus(row.volume!);
    const target = cumulative.times(draft.feeAmount).dividedBy(volume).toDecimalPlaces(2);
    result.set(row.sourceId, target.minus(allocated).toFixed(2));
    allocated = target;
  }
  return result;
}

export function patch(draft: Partial<FeeRow>, old: FeeRow | undefined, write: (key: string) => boolean): FeePatch {
  const next: FeePatch = old ? { id: old.id, version: old.version } : {};
  const itemized = !!(draft.itemized || old?.itemized);
  if (!old && write('kind')) {
    next.kind = draft.kind;
    if (draft.kind === '进口费用' && draft.allocations && ['sourceId', 'volume', 'voyage', 'departurePortId', 'arrivalPortId'].every(write)) {
      next.voyage = draft.voyage?.trim();
      next.departurePortId = draft.departurePortId;
      next.arrivalPortId = draft.arrivalPortId;
      next.allocations = draft.allocations.map(({ sourceId, sourceVersion, volume }) => ({ sourceId, sourceVersion, volume }));
    } else if (!itemized && draft.sourceId && write('sourceId')) {
      next.sourceId = draft.sourceId;
      next.sourceVersion = draft.sourceVersion;
      if (draft.kind === '出口发票' && write('sourceLineId')) {
        if (draft.invoiceLines) next.sourceLineIds = draft.invoiceLines.flatMap((item) => (item.sourceLineId ? [item.sourceLineId] : []));
        else next.sourceLineId = draft.sourceLineId;
      }
    }
  }
  // 新建按行引用来源。修改只报有变化的行，不回传客户、数量、计价快照或任何票头来源。
  if (
    itemized &&
    draft.kind === '出口发票' &&
    draft.invoiceItems &&
    (old ? old.itemized && old.invoiceItems : ['kind', 'sourceId', 'sourceLineId'].every(write))
  ) {
    const previous = new Map(old?.invoiceItems?.map((item) => [item.sourceLineId, item]));
    const changes: InvoiceItemPatch[] = [];
    for (const item of draft.invoiceItems) {
      const { sourceId, sourceLineId, sourceVersion, currencyCode } = item;
      const before = previous.get(sourceLineId);
      if (!sourceLineId || (old && !before)) continue;
      const diff: InvoiceItemPatch = { sourceLineId };
      const price = item.declarePrice?.trim();
      if (write('declarePrice') && price && compareNumber(price, before ? before.declarePrice : item.price) !== 0) {
        diff.declarePrice = displayDecimal(price);
      }
      const remark = item.remark?.trim() ?? '';
      if (write('remark') && remark !== (before?.remark?.trim() ?? '')) diff.remark = remark;
      if (!old) changes.push({ sourceId, sourceVersion, currencyCode, ...diff });
      else if (diff.declarePrice !== undefined || diff.remark !== undefined) changes.push(diff);
    }
    if (changes.length) next.invoiceItems = changes;
  }
  for (const key of ['declarePrice', 'feeId', 'feeAmount', 'voucher', 'remark'] as const) {
    if (!write(key) || (key === 'declarePrice' && (itemized || draft.kind !== '出口发票'))) continue;
    const value = draft[key]?.trim() ?? '';
    if (key === 'declarePrice' && value) {
      if (compareNumber(value, old ? old.declarePrice : draft.price) !== 0) next.declarePrice = displayDecimal(value);
      continue;
    }
    if (value !== (old?.[key]?.trim() ?? '')) next[key] = value;
  }
  if (!draft.allocations && write('attachments') && draft.attachments) {
    const ids = draft.attachments.flatMap((item) => (item.id ? [item.id] : []));
    if (ids.join(',') !== (old?.attachments ?? []).map((item) => item.id).join(',')) next.attachments = ids;
  }
  return next;
}
