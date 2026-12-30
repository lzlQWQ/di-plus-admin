import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { Values } from '/@/components/business/design/page-design';

export type Kind = 'EMBROIDERY' | 'METAL' | 'TRIM';
export type Status = 'OPEN' | 'CLOSED' | 'VOID';
export type LineStatus = 'OPEN' | 'WAITING' | 'QUOTED' | 'PENDING' | 'AWARDED' | 'TRANSFERRED';
export type Action = 'assign' | 'withdraw' | 'quote' | 'award' | 'reopen' | 'change' | 'approve' | 'transfer' | 'close' | 'void';
export interface BidQuery extends PageParamModel {
  keyword?: string;
  archiveId?: Id;
  status?: Status;
  urgent?: boolean;
  extensionFilter?: string;
}
interface Header {
  sampleId?: Id;
  designerId?: Id;
  teamName?: string;
  processNo?: string;
  description?: string;
  needSample?: boolean;
  sampleDate?: string | null;
  deadline?: string | null;
  extensions?: Values;
}
interface Volume {
  quantity?: string | null;
  unitName?: string;
}
export interface Demand extends Volume {
  kind?: Kind;
  categoryId?: Id;
  part?: string;
  stitches?: number | null;
  artworkId?: Id;
  artwork?: UploadPreviewFile;
  spec?: string;
  material?: string;
  mold?: string;
  width?: string | null;
  technique?: string;
  rowExtensions?: Values;
}
export interface BidAdd extends Header {
  lines: Demand[];
}
export interface BidLine extends Demand {
  id: Id;
  categoryName?: string;
  roundNo?: number;
  lineStatus?: LineStatus;
  deadline?: string;
  awardId?: Id;
  pricingId?: Id;
  cooperationId?: Id;
  /** 由服务端按中标供方类型、授权和转出状态确认。 */
  canLinkCooperation?: boolean;
  lowestQuoteId?: Id;
  pendingId?: Id;
}
interface Audit {
  createByName?: string;
  createTime?: string;
}
interface Participant extends Audit {
  id: Id;
  lineId?: Id;
  archiveId?: Id;
  archiveName?: string;
  roundNo?: number;
}
export interface Assignment extends Participant {
  withdrawn?: boolean;
  reason?: string;
}
export interface QuoteEntry extends Volume {
  assignmentId?: Id;
  price?: string | null;
  currencyId?: Id;
  taxIncluded?: boolean;
  taxFee?: string | null;
  moldFee?: string | null;
  allocated?: boolean;
  deliveryDate?: string | null;
  proofId?: Id;
  remark?: string;
  qualityNote?: string;
  rowExtensions?: Values;
}
export interface Quote extends Participant, QuoteEntry {
  canTransferPricing?: boolean;
  grade?: string;
  relationId?: Id;
  state?: string;
  firstQuote?: boolean;
  total?: string;
  delta?: string;
  difference?: string;
  current?: boolean;
  source?: string;
  currencyName?: string;
  proof?: UploadPreviewFile;
}
export interface BidEvent extends Audit {
  id: Id;
  lineId?: Id;
  action?: string;
  quoteId?: Id;
  oldQuoteId?: Id;
  reason?: string;
  deadline?: string;
  applicantId?: Id;
  approverId?: Id;
  applicantName?: string;
  approverName?: string;
  requestId?: Id;
  pricingId?: Id;
  cooperationId?: Id;
  canApprove?: boolean;
}
export interface BidVO extends Header, Audit {
  id: Id;
  version: number;
  bidNo?: string;
  autoDraft?: boolean;
  sampleNo?: string;
  styleName?: string;
  styleCode?: string;
  designerName?: string;
  status?: Status;
  urgent?: boolean;
  lines?: BidLine[];
  assignments?: Assignment[];
  quotes?: Quote[];
  events?: BidEvent[];
}
export interface PriceEntry {
  materialId?: Id;
  spec?: string;
  minQty?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
  taxIncluded?: boolean;
  extensions?: Values;
}
export interface Operation extends PriceEntry, QuoteEntry {
  id: Id;
  version: number;
  lineId?: Id;
  archiveId?: Id;
  reason?: string;
  confirmed?: boolean;
  deadline?: string | null;
  quoteId?: Id;
  requestId?: Id;
  approved?: boolean;
  transfer?: PriceEntry & { id: Id; version: number; lineId: Id; confirmed: true };
  cooperationId?: Id;
}

import Decimal from 'decimal.js';
import type { useUserStore } from '/@/store/modules/system/user';
import { labels, processFields, requiredHeader, requiredLine, requiredQuote } from '/@/constants/business/srm/bid/bid-const';

const grants: Record<string, string> = {
  sampleNo: 'sampleId',
  styleCode: 'sampleId',
  styleName: 'sampleId',
  designerName: 'designerId',
  categoryName: 'categoryId',
  archiveName: 'archiveId',
  currencyName: 'currencyId',
  artwork: 'artworkId',
  proof: 'proofId',
  createByName: 'createBy',
  applicantName: 'applicantId',
  approverName: 'approverId',
};
export function bidAccess(user: Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'>) {
  const can = (action: string) => user.permissionsReady && user.hasPermission('srm:bid:query') && user.hasPermission('srm:bid:' + action);
  const linked = (prefix: string, resource: string, ...fields: string[]) =>
    user.hasPermission(prefix + ':query') && fields.every((f) => user.canViewField(resource, f));
  function view(key: string): boolean {
    const field = grants[key] ?? key;
    if (!can('query') || !user.canViewField('srmBid', field)) return false;
    switch (field) {
      case 'sampleId':
        return (
          linked('sample:order', 'sampleOrder', 'number', 'status') &&
          (!['styleName', 'styleCode'].includes(key) ||
            (user.canViewField('sampleOrder', 'styleId') && linked('product:item', 'productItem', 'code', 'name')))
        );
      case 'designerId':
      case 'applicantId':
      case 'approverId':
        return linked('system:user', 'systemUser', 'realName');
      case 'categoryId':
        return linked('srm:directory', 'srmDirectory', 'mainName', 'firstName', 'name');
      case 'currencyId':
        return linked('basic:currency', 'basicCurrency', 'name');
      case 'archiveId':
        return linked('partner:supplier', 'partnerSupplier', 'name') || linked('partner:factory', 'partnerFactory', 'name');
      case 'urgent':
        return user.canViewField('srmBid', 'deadline');
      case 'grade':
      case 'state':
        return (
          (field !== 'grade' || linked('srm:score', 'srmScore', 'effectiveGrade')) &&
          linked('srm:relation', 'srmRelation', field === 'grade' ? 'effectiveGrade' : 'cooperationState') &&
          view('categoryId')
        );
      case 'delta':
      case 'lowestQuoteId':
      case 'difference':
        return can('compare');
      default:
        return true;
    }
  }
  const write = (key: string, create = false) =>
    view(key) &&
    user.canEditField(create ? 'srmBidCreate' : 'srmBid', key) &&
    (!['artworkId', 'proofId'].includes(key) || user.hasPermission('support:file:upload'));
  const create = (key: string) =>
    write(key, true) && (key !== 'categoryId' || user.canViewField('srmDirectory', 'enabled')) && (key !== 'sampleId' || view('styleName'));
  const comparable = () =>
    can('compare') &&
    ['quotes', 'archiveId', 'quantity', 'unitName', 'price', 'moldFee', 'allocated', 'taxFee', 'taxIncluded', 'currencyId', 'total'].every(view);
  function comparison(prior?: Quote, proposal?: Quote, lowest?: Quote, transfer = false) {
    const result: { title: string; quote: Quote }[] = [];
    if (!comparable()) return result;
    if (prior) result.push({ title: transfer ? '中标报价' : '原中标报价', quote: prior });
    if (proposal) result.push({ title: '拟中标报价', quote: proposal });
    if (proposal && lowest && view('lowestQuoteId')) {
      const same = result.find((column) => column.quote.id === lowest.id);
      if (same) same.title += ' · 最低总价';
      else result.push({ title: '最低总价', quote: lowest });
    }
    return result;
  }
  const initialLine = (record: BidVO, focus?: Id) => {
    if (!view('lines')) return;
    const lines = record.lines ?? [];
    if (focus && lines.some((row) => row.id === focus)) return focus;
    if (can('approve') && ['events', 'canApprove', 'pendingId', 'lineStatus'].every(view)) {
      const pending = new Set(record.events?.filter((event) => event.canApprove).map((event) => event.id));
      const assigned = lines.find((row) => row.lineStatus === 'PENDING' && row.pendingId && pending.has(row.pendingId));
      if (assigned) return assigned.id;
    }
    return lines[0]?.id;
  };
  const editableKind = (kind: Kind) => processFields[kind].every(create);
  const missingCreation = () => [...requiredHeader, ...requiredLine].filter((k) => !create(k)).map((k) => labels[k]);
  return { view, can, write, create, comparable, comparison, editableKind, missingCreation, initialLine };
}

export function canOperate(doc: BidVO, action: Action, line?: BidLine) {
  if (doc.status !== 'OPEN') return false;
  if (action === 'close' || action === 'void') return true;
  if (!line?.lineStatus) return false;
  switch (action) {
    case 'quote':
    case 'withdraw':
      return ['WAITING', 'QUOTED'].includes(line.lineStatus);
    case 'assign':
    case 'reopen':
      return ['OPEN', 'WAITING', 'QUOTED'].includes(line.lineStatus);
    case 'award':
      return line.lineStatus === 'QUOTED';
    case 'change':
    case 'transfer':
      return line.lineStatus === 'AWARDED';
    case 'approve':
      return line.lineStatus === 'PENDING';
  }
}

export function pickFields<T extends object>(data: T, fields: string[], allowed: (key: string) => boolean): Partial<T> {
  const result: Partial<T> = {};
  for (const key of fields) {
    if (!allowed(key)) continue;
    const value = Reflect.get(data, key);
    if (value == null || value === '') continue;
    Reflect.set(result, key, typeof value === 'string' ? value.trim() : value);
  }
  return result;
}
export function createPayload(draft: BidAdd, allowed: (key: string) => boolean): BidAdd {
  const body = pickFields(
    draft,
    [...requiredHeader.filter((key) => key !== 'lines'), 'description', ...(draft.needSample ? ['sampleDate'] : [])],
    allowed
  );
  return {
    ...body,
    lines: allowed('lines')
      ? draft.lines.map((line) => pickFields(line, [...requiredLine, ...(line.kind ? processFields[line.kind] : [])], allowed))
      : [],
  };
}
export function missingField(row: object, keys: string[], names: Record<string, string> = labels) {
  const key = keys.find((k) => {
    const value = Reflect.get(row, k);
    return value == null || (typeof value === 'string' && !value.trim());
  });
  return key ? '请填写' + names[key] : undefined;
}
export function validateDemand(row: Demand) {
  return (
    missingField(row, [...requiredLine, ...(row.kind ? processFields[row.kind] : [])]) ||
    (!new Decimal(row.quantity!).gt(0) ? '数量须大于零' : undefined) ||
    (row.kind === 'TRIM' && !new Decimal(row.width!).gt(0) ? '宽度须大于零' : undefined) ||
    (row.kind === 'EMBROIDERY' && (!Number.isInteger(row.stitches) || row.stitches! <= 0) ? '针数须为正整数' : undefined)
  );
}
// 代录时按工艺校验输入金额。已保存的报价仍以折算单价展示。
export function quoteLabels(kind?: Kind): Record<string, string> {
  if (!kind) return labels;
  return kind === 'METAL' ? { ...labels, quantity: '单套用量' } : { ...labels, price: '整行报价', taxIncluded: '报价含税' };
}
export function validateQuote(row: QuoteEntry, kind?: Kind) {
  const names = quoteLabels(kind);
  return (
    missingField(row, requiredQuote, names) ||
    (!new Decimal(row.price!).gt(0) ? names.price + '须大于零' : undefined) ||
    (!new Decimal(row.quantity!).gt(0) ? names.quantity + '须大于零' : undefined) ||
    (new Decimal(row.taxFee!).lt(0) || new Decimal(row.moldFee!).lt(0) ? '税费和开模费不能为负' : undefined)
  );
}
// 完整字段可见时仅供录入核对。比价与审批始终使用服务端核定的总价、差额和最低价标识。
const Money = Decimal.clone({ precision: 44 });
export function estimate(row: QuoteEntry, kind?: Kind) {
  if (missingField(row, ['price', 'quantity', 'taxIncluded', 'taxFee', 'moldFee', 'allocated'])) return;
  if (!kind) return;
  return kind === 'METAL' ? new Money(row.price!).times(row.quantity!).toFixed() : new Money(row.price!).toFixed();
}
export function unitPrice(row: QuoteEntry) {
  if (!row.price || !row.quantity || !new Money(row.quantity).gt(0)) return;
  return new Money(row.price).div(row.quantity).toDecimalPlaces(8, Decimal.ROUND_HALF_UP).toFixed();
}
// 仅按详情返回的有效报价与差额提示审批路径；服务端提交时会重算。
export function lowestAward(line: BidLine | undefined, quote: Quote | undefined, quotes: Quote[]) {
  return (
    quote?.current === true &&
    quote.id === line?.lowestQuoteId &&
    quote.delta != null &&
    new Decimal(quote.delta).isZero() &&
    !quote.difference &&
    !quotes.some((q) => q.current === true && (q.delta == null || !!q.difference))
  );
}
export function needsReason(action: Action, line?: BidLine, quote?: Quote, approved?: boolean) {
  if (action === 'award') return !line?.lowestQuoteId || quote?.id !== line.lowestQuoteId || !!quote?.difference || quote?.state === 'LIMITED';
  if (action === 'approve') return approved === false;
  return ['withdraw', 'change', 'reopen', 'close', 'void'].includes(action);
}
