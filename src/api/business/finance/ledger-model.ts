import dayjs from 'dayjs';
import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { NoteValue, NoteQuery } from '/@/components/business/report-note/notes';
import type { Values } from '/@/components/business/design/page-design';
import { displayDecimal } from '/@/lib/decimal';
import type { Kind } from './finance-api';
import { auditTime, config, financeKinds, partnerNames } from './finance-model';

export const views = {
  BALANCE: '余额表',
  ACTIVITY: '发生额',
  DETAIL: '往来台账',
  QUARTER: '季度对账',
  DOCUMENT: '单据分组',
  OPEN: '未结构成',
  SEASON: '季节对账',
};
export type LedgerView = keyof typeof views;
export type Partner = 'CUSTOMER' | 'FACTORY' | 'SUPPLIER';
const identity = { payable: '方向', partnerName: '往来单位', partnerType: '往来类型', currencyCode: '币种' };
const amounts = {
  opening: '期初余额',
  increase: '增加额',
  decrease: '减少额',
  net: '发生净额',
  closing: '期末余额',
  baseOpening: '本币期初',
  baseIncrease: '本币增加额',
  baseDecrease: '本币减少额',
  baseNet: '本币净额',
  baseClosing: '本币期末',
};
const labels = {
  ...identity,
  season: '过账季节',
  settledAmount: '已结抵扣额',
  unsettledAmount: '未结额',
  quarter: '季度',
  kind: '来源类型',
  number: '财务单号',
  date: '业务日期',
  entryTime: '记账时间',
  eventType: '记账动作',
  ...amounts,
  entries: '流水笔数',
};
export interface LedgerQuery extends HeaderQuery, NoteQuery {
  view: LedgerView;
  startDate: string;
  endDate: string;
  openAsOf?: string;
  pageNum: number;
  pageSize: number;
  payable?: boolean;
  partnerType?: Partner;
  partnerId?: Id;
  partnerName?: string;
  currencyCode?: string;
  kind?: Kind;
  zeroHidden?: boolean;
  extensionFilter?: string;
  sourceSort?: string;
  sourceAsc?: boolean;
}
export interface LedgerRow extends Partial<Record<keyof typeof amounts, string>> {
  note?: NoteValue;
  id: Id;
  documentId?: Id;
  payable?: boolean;
  partnerType?: Partner;
  partnerId?: Id;
  partnerName?: string;
  currencyCode?: string;
  quarter?: string;
  season?: string;
  settledAmount?: string;
  unsettledAmount?: string;
  kind?: Kind;
  number?: string;
  date?: string;
  eventType?: 'POSTED' | 'REVERSED';
  entryTime?: string;
  entries?: number;
  extensions?: Values;
}
export const rowKey = (row: LedgerRow) => (row.quarter ? row.id + '@' + row.quarter : row.id);
export const sourceMeta = financeKinds.map(config);
export const kindMeta = (kind?: string) => sourceMeta.find((m) => m.kind === kind);
export function ledgerAccess(user: {
  permissionsReady: boolean;
  hasPermission: (code: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
}) {
  const can = () => user.permissionsReady && user.hasPermission('finance:ledger:query');
  const field = (key: string) => can() && user.canViewField('financeLedger', key);
  const source = (kind?: string) => {
    const meta = kindMeta(kind);
    return (
      can() &&
      !!meta &&
      user.hasPermission(meta.permission + 'query') &&
      ['balance', 'totalAmount', 'lines', 'amount', 'status', 'partnerType', 'partnerId', 'currencyId', 'postTime', 'reverseTime'].every((key) =>
        user.canViewField(meta.resource, key)
      )
    );
  };
  const forView = (view: LedgerView, kind?: string) => {
    const meta = kindMeta(kind);
    if (!meta || !source(kind)) return false;
    if (view !== 'OPEN' && view !== 'DOCUMENT') return true;
    if (!user.canViewField(meta.resource, 'number')) return false;
    return view === 'DOCUMENT' || (
      !['receipt', 'payout'].includes(meta.kind) &&
      user.hasPermission(meta.permission + 'matchQuery') &&
      (!meta.kind.endsWith('statement') || user.canViewField(meta.resource, 'settled')) &&
      ['matchTargetId', 'matchAmount', 'matchStatus', 'matchRemaining'].every((key) => user.canViewField(meta.resource, key))
    );
  };
  const allowed = (view: LedgerView) => {
    if (!Object.keys(identity).every(field)) return false;
    if (view === 'SEASON') return field('season') && user.hasPermission('product:item:query') && user.canViewField('productItem', 'seasonId');
    if (view === 'OPEN' || view === 'DOCUMENT') {
      return field('kind') && field('number') && sourceMeta.some((m) => forView(view, m.kind)) &&
        (view === 'DOCUMENT' || ['entryTime', 'net', 'settledAmount', 'unsettledAmount'].every(field));
    }
    return view === 'BALANCE' || field(view === 'ACTIVITY' ? 'kind' : view === 'DETAIL' ? 'entryTime' : 'quarter');
  };
  const detail = (kind?: string) => {
    const meta = kindMeta(kind);
    return allowed('DETAIL') && field('number') && field('kind') && !!meta && source(meta.kind) && user.canViewField(meta.resource, 'number');
  };
  // 只提前隐藏没有任何可导出来源的入口。涉及多种来源时，后端按实际入账记录逐一复核。
  const canExport = (view: LedgerView, kind?: Kind, payable?: boolean, partnerType?: Partner) =>
    allowed(view) &&
    user.hasPermission('finance:ledger:export') &&
    sourceMeta.some(
      (m) =>
        (!kind || m.kind === kind) &&
        (payable == null || m.payable === payable) &&
        (!partnerType || m.payable === (partnerType !== 'CUSTOMER')) &&
        forView(view, m.kind) &&
        user.hasPermission(m.permission + 'export')
    );
  return { can, field, source, allowed, detail, canExport, forView };
}
type Access = ReturnType<typeof ledgerAccess>;
const numeric = (key: string) => Object.hasOwn(amounts, key) || key === 'settledAmount' || key === 'unsettledAmount';
export function ledgerColumns(view: LedgerView, access: Access) {
  if (!access.allowed(view)) return [];
  const keys = [
    ...(view === 'QUARTER' ? ['quarter'] : []),
    ...(view === 'SEASON' ? ['season'] : []),
    ...(view === 'DOCUMENT' ? ['number', 'date', 'kind'] : []),
    ...(view === 'OPEN' ? ['number', 'entryTime', 'date', 'kind'] : []),
    ...(view === 'DETAIL' ? ['entryTime', 'number', 'eventType'] : []),
    ...Object.keys(identity),
    ...(view === 'DETAIL' || view === 'ACTIVITY' ? ['kind'] : []),
    ...(view === 'OPEN'
      ? ['net', 'settledAmount', 'unsettledAmount']
      : Object.keys(amounts).filter((key) => view !== 'ACTIVITY' || !['opening', 'closing', 'baseOpening', 'baseClosing'].includes(key))),
    ...(view === 'DETAIL' ? ['date'] : view === 'OPEN' ? [] : ['entries']),
  ];
  const titles =
    view === 'DETAIL'
      ? { ...labels, opening: '记账前余额', closing: '记账后余额', baseOpening: '记账前本币余额', baseClosing: '记账后本币余额' }
      : labels;
  return keys.filter(access.field).map((key) => ({
    title: titles[key as keyof typeof titles],
    dataIndex: key,
    align: numeric(key) || key === 'entries' ? 'right' : undefined,
    width: ['partnerName', 'number', 'entryTime'].includes(key) ? 200 : ['payable', 'currencyCode'].includes(key) ? 100 : 136,
  }));
}
export function formatLedger(key: string, value: unknown) {
  if (value == null || value === '') return '—';
  if (numeric(key)) return displayDecimal(value);
  if (key === 'payable') return value === true ? '应付' : value === false ? '应收' : '—';
  if (key === 'eventType') return value === 'POSTED' ? '过账' : value === 'REVERSED' ? '冲销' : '—';
  if (key === 'kind') return kindMeta(String(value))?.title || '—';
  if (key === 'partnerType') return partnerNames[String(value)] || '—';
  if (key === 'entryTime') return auditTime(String(value));
  return String(value);
}
export function periodIssue(start?: string, end?: string, openAsOf?: string) {
  if (!start || !end) return '请选择记账期间';
  if (start > end) return '记账开始日期不能晚于结束日期';
  if (dayjs(end).isAfter(dayjs(start).add(5, 'year'))) return '记账期间最长为 5 年';
  if (openAsOf && openAsOf.slice(0, 10) < start) return '核算时点不能早于记账起始日';
}
export function drilldown(row: LedgerRow, query: LedgerQuery, access: Access): LedgerQuery | undefined {
  if (
    ['DETAIL','OPEN','DOCUMENT','SEASON'].includes(query.view) ||
    !access.allowed(query.view) ||
    !access.allowed('DETAIL') ||
    !access.field('partnerId') ||
    !row.partnerId ||
    !row.partnerType ||
    !row.currencyCode ||
    row.payable == null
  )
    return;
  const kind = query.view === 'ACTIVITY' ? row.kind : query.kind;
  if (query.view === 'ACTIVITY' && !kind) return;
  if (kind && (!access.field('kind') || !access.forView(query.view, kind))) return;
  let { startDate, endDate } = query;
  if (query.view === 'QUARTER') {
    const match = /^(\d{4})-Q([1-4])$/.exec(row.quarter ?? '');
    if (!match) return;
    const first = dayjs(match[1] + '-01-01').add((Number(match[2]) - 1) * 3, 'month');
    const left = first.format('YYYY-MM-DD'),
      right = first.add(3, 'month').subtract(1, 'day').format('YYYY-MM-DD');
    if (left > startDate) startDate = left;
    if (right < endDate) endDate = right;
  }
  if (periodIssue(startDate, endDate)) return;
  // 仅保留定位流水所需的维度，汇总金额条件不可带入单笔明细。
  return {
    view: 'DETAIL',
    pageNum: 1,
    pageSize: query.pageSize,
    startDate,
    endDate,
    payable: row.payable,
    partnerType: row.partnerType,
    partnerId: row.partnerId,
    currencyCode: row.currencyCode,
    kind,
  };
}
export function requestFor(
  query: LedgerQuery,
  access: Access,
  sourceColumns: readonly { dataIndex: string; headerFilterGroup?: string }[] = []
): LedgerQuery | undefined {
  const { view, kind, partnerId, partnerType, startDate, endDate } = query;
  if (!access.allowed(view) || periodIssue(startDate, endDate, view === 'OPEN' ? query.openAsOf : undefined)) return;
  if (partnerId && (!access.field('partnerId') || !partnerType)) return;
  if (kind && (!access.field('kind') || !access.forView(view, kind))) return;
  if (query.extensionFilter && (view !== 'DETAIL' || !kind || !access.detail(kind))) return;
  const fields = new Set(ledgerColumns(view, access).map((c) => c.dataIndex));
  const result: LedgerQuery = {
    view,
    startDate,
    endDate,
    pageNum: query.pageNum,
    pageSize: query.pageSize,
    payable: query.payable,
    partnerType,
    partnerId,
    kind,
    partnerName: query.partnerName?.trim() || undefined,
    currencyCode: query.currencyCode?.trim() || undefined,
  };
  if (query.extensionFilter) result.extensionFilter = query.extensionFilter;
  if (view === 'OPEN' && query.openAsOf) result.openAsOf = query.openAsOf;
  if (view === 'DETAIL' && query.noteFilter) result.noteFilter = query.noteFilter;
  if (view === 'DETAIL' && query.noteSort && query.noteAsc != null && !query.headerSort) {
    result.noteSort = query.noteSort;
    result.noteAsc = query.noteAsc;
  }
  if (query.zeroHidden && ['BALANCE','QUARTER','DOCUMENT','SEASON'].includes(view) && access.field('closing')) result.zeroHidden = true;
  if (query.headerSort && fields.has(query.headerSort.field)) result.headerSort = { ...query.headerSort };
  else if (query.headerSort && view === 'DETAIL' && kind && access.detail(kind)) {
    const resource = kindMeta(kind)?.resource;
    if (resource && sourceColumns.some((c) => c.headerFilterGroup === resource && c.dataIndex === query.headerSort?.field)) {
      result.sourceSort = query.headerSort.field;
      result.sourceAsc = query.headerSort.asc;
    }
  }
  if (query.headerFilters?.length) result.headerFilters = query.headerFilters.filter((f) => fields.has(f.field)).map((f) => ({ ...f }));
  return result;
}
