import Decimal from 'decimal.js';
import dayjs from 'dayjs';
import { can, canView, configs, type DocumentRow, type Kind } from '/@/api/business/cooperation/cooperation-api';
import type {
  AdjustmentKind,
  AdjustmentLine,
  Adjustments,
  Application,
  Craft,
  Fee,
  Installment,
} from '/@/api/business/cooperation/adjustment/adjustment-model';
import { draftValue } from '/@/components/framework/record-panel/draft-value';
import { outputAmount, text, total, validQuantity } from '/@/components/business/cooperation/components/detail-lines';
import { displayDecimal } from '/@/lib/decimal';
import { useUserStore } from '/@/store/modules/system/user';
import type { useRowColumns } from '/@/components/business/design/row-columns';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { Id } from '/@/types/id';

const termFields = ['installmentDate', 'installmentAmount', 'installmentNote'];
const craftFields = ['craftName', 'craftPrice'];

export function adjustmentKind(kind: Kind): AdjustmentKind | undefined {
  if (
    (kind === 'process' || kind === 'material') &&
    ['status', 'lines', 'lineType', 'quantity', 'adjustmentStatus'].every((key) => canView(kind, key))
  )
    return kind;
}

export function rights(kind: AdjustmentKind) {
  const user = useUserStore();
  const currency =
    user.hasPermission('basic:currency:query') &&
    user.canViewField('basicCurrency', 'code') &&
    user.canViewField('basicCurrency', 'name') &&
    canView(kind, 'installmentCurrencyId');
  const rate = currency && user.canViewField('basicCurrency', 'exchangeRate') && canView(kind, 'installmentRate');
  const termAmount = canView(kind, 'installmentAmount') && canView(kind, 'totalAmount');
  const view = (key: string) => {
    if (key === 'installmentCurrencyId') return currency;
    if (key === 'installmentRate') return rate;
    if (key === 'installmentAmount') return termAmount;
    if (key === 'installmentForeignAmount') return rate && termAmount && canView(kind, key);
    if (key === 'feeAmount') return canView(kind, 'extraFee') && canView(kind, key);
    return canView(kind, key) && (key !== 'craftPrice' || canView(kind, 'price'));
  };
  const edit = (key: string) => view(key) && user.canEditField(configs[kind].resource, key);
  const apply = !!adjustmentKind(kind) && can(kind, 'adjust') && edit('adjustmentReason');
  const price = apply && can(kind, 'price');
  const unit = price && edit('lines') && edit('price');
  return {
    view,
    review: !!adjustmentKind(kind) && can(kind, 'approveAdjustment') && view('adjustmentReason'),
    quantity: apply && edit('lines') && edit('quantity'),
    price: unit,
    crafts: unit && craftFields.every(edit),
    extraFee: price && edit('extraFee'),
    contractText: apply && edit('contractText'),
    contractFiles: apply && edit('contractFiles'),
    fees: price && ['extraFee', 'feeName', 'feeAmount', 'feeNote'].every(edit),
    currency: apply && edit('installmentCurrencyId') && view('installmentForeignAmount') && user.canViewField('basicCurrency', 'baseFlag'),
    installments: apply && termFields.every(edit),
  };
}
type Rights = ReturnType<typeof rights>;
export type DraftLine = {
  lineId: Id;
  lineType: string;
  minimum?: string;
  quantity?: string | null;
  price?: string | null;
  crafts: Craft[];
};
export type Draft = {
  reason: string;
  contractText: string;
  extraFee?: string | null;
  contractFiles: UploadPreviewFile[];
  fees: Fee[];
  installments: Installment[];
  lines: DraftLine[];
};

export function initial(document: DocumentRow, data: Adjustments, access: Rights): Draft {
  const approved = data.history.filter((item) => item.status === 'APPROVED');
  const latest = approved[0];
  // 合同和分期是整单快照，工序从每行最近一次已审变动中恢复，空数组表示已清除拆价。
  const prior = new Map<Id, Craft[]>();
  for (const item of approved) {
    for (const row of item.lines) if (!prior.has(row.lineId)) prior.set(row.lineId, row.crafts ?? []);
  }
  const limits = new Map(data.limits?.map((row) => [row.lineId, row.minimum]));
  return {
    reason: '',
    contractText: access.view('contractText') ? latest?.contractText ?? '' : '',
    extraFee: access.view('extraFee') ? text(document.extraFee) : undefined,
    contractFiles: access.view('contractFiles') ? (latest?.contractFiles ?? []).map((file) => ({ ...file })) : [],
    fees:
      latest?.fees?.map((fee) => ({
        id: fee.id,
        name: access.view('feeName') ? fee.name : undefined,
        amount: access.view('feeAmount') ? fee.amount : undefined,
        note: access.view('feeNote') ? fee.note : undefined,
        rowExtensions: access.view('feeName') && fee.rowExtensions ? structuredCloneValues(fee.rowExtensions) : undefined,
      })) ?? [],
    installments:
      latest?.installments?.map((term) => ({
        id: term.id,
        rowExtensions: term.rowExtensions && structuredCloneValues(term.rowExtensions),
        currencyId: access.view('installmentCurrencyId') ? term.currencyId : undefined,
        currencyName: access.view('installmentCurrencyId') ? term.currencyName : undefined,
        rate: access.view('installmentRate') ? term.rate : undefined,
        foreignAmount: access.view('installmentForeignAmount') ? term.foreignAmount : undefined,
        date: access.view('installmentDate') ? term.date : undefined,
        amount: access.view('installmentAmount') ? term.amount : undefined,
        note: access.view('installmentNote') ? term.note : undefined,
      })) ?? [],
    lines: (document.lines ?? []).map((line) => {
      if (!line.id) throw new Error('加工单明细不完整');
      return {
        lineId: line.id,
        lineType: text(line.lineType) ?? '',
        minimum: access.view('available') ? limits.get(line.id) : undefined,
        quantity: text(line.quantity),
        price: access.view('price') ? text(line.price) : undefined,
        crafts:
          prior.get(line.id)?.map((craft) => ({
            id: craft.id,
            rowExtensions: craft.rowExtensions && structuredCloneValues(craft.rowExtensions),
            name: access.view('craftName') ? craft.name : undefined,
            price: access.view('craftPrice') ? craft.price : undefined,
          })) ?? [],
      };
    }),
  };
}

function structuredCloneValues(values: Record<string, string[]>) {
  return Object.fromEntries(Object.entries(values).map(([code, items]) => [code, [...items]]));
}

// 工序按整单导入。仅展开真实工序，排序、筛选和没有拆价的产出占位均不影响草稿顺序。
export function adjustmentSheet(draft: Draft) {
  return {
    adjustmentCrafts: draft.lines.flatMap((line) => line.crafts),
    adjustmentTerms: draft.installments,
    adjustmentFees: draft.fees,
  };
}

export function occupied(line: DraftLine) {
  return validQuantity(line.minimum);
}

function valid(value: unknown) {
  return /^\d{1,18}(?:\.\d{1,8})?$/.test(displayDecimal(value));
}
export function unitPrice(line: DraftLine) {
  if (!line.crafts.length || !line.crafts.every((c) => valid(c.price))) return line.price;
  return total(line.crafts, 'price');
}
export function feeAmount(draft: Draft) {
  return draft.fees.length && draft.fees.every((row) => valid(row.amount)) ? total(draft.fees, 'amount') : draft.extraFee ?? undefined;
}
export function amount(draft: Draft) {
  return outputAmount(
    draft.lines.map((row) => ({ lineType: row.lineType, price: unitPrice(row), quantity: row.quantity })),
    feeAmount(draft)
  );
}

type Validation = { error: string; tab: string; lineId?: Id; craft?: Craft } | { body: Application };
export function validate(
  document: DocumentRow,
  base: Draft,
  draft: Draft,
  access: Rights,
  fields?: Pick<ReturnType<typeof useRowColumns>, 'prepare' | 'missing'>
): Validation {
  const error = (message: string, tab = 'lines', lineId?: Id, craft?: Craft) => ({ error: message, tab, lineId, craft });
  if (!document.id || document.version == null || document.status !== 'APPROVED') return error('请重新打开已审加工单');
  const reason = draft.reason.trim();
  if (!reason || reason.length > 300) return error('请填写调整原因，最多 300 字');
  const sheet = adjustmentSheet(draft);
  const missing = fields?.missing(
    sheet,
    adjustmentSheet(base),
    (group) =>
      (group === 'adjustmentCrafts' && access.crafts) ||
      (group === 'adjustmentTerms' && access.installments) ||
      (group === 'adjustmentFees' && access.fees)
  );
  if (missing?.group === 'adjustmentCrafts') {
    // 明细校验以整单工序为序。定位不能套用表格位置，未拆价产出也占展示行。
    const craft = sheet.adjustmentCrafts[missing.index];
    const line = draft.lines.find((row) => row.crafts.includes(craft));
    return error(missing.message, 'crafts', line?.lineId, craft);
  }
  if (missing) return error(missing.message, missing.group === 'adjustmentFees' ? 'fees' : 'terms');
  const body: Application = { id: document.id, version: document.version, reason, lines: [] };
  const attachments = draft.contractFiles.flatMap((file) => (file.id ? [file.id] : []));
  if (draftValue(attachments) !== draftValue(base.contractFiles.map((file) => file.id))) {
    if (
      !access.contractFiles ||
      attachments.length !== draft.contractFiles.length ||
      attachments.length > 20 ||
      new Set(attachments).size !== attachments.length
    )
      return error('请核对合同附件权限、数量和重复文件', 'files');
    body.contractFiles = attachments;
  }
  if (draftValue(draft.fees) !== draftValue(base.fees)) {
    if (!access.fees || draft.fees.length > 60) return error('请核对费用权限，最多 60 行', 'fees');
    body.fees = [];
    for (const [index, fee] of draft.fees.entries()) {
      if (!fee.name?.trim() || fee.name.trim().length > 80 || !valid(fee.amount) || !validQuantity(fee.amount) || (fee.note?.length ?? 0) > 200)
        return error('第 ' + (index + 1) + ' 行请填写费用名称和正金额，备注最多 200 字', 'fees');
      body.fees.push({ id: fee.id, name: fee.name.trim(), amount: displayDecimal(fee.amount), note: fee.note?.trim() });
    }
    if (!valid(total(draft.fees, 'amount'))) return error('费用合计超出金额范围', 'fees');
    fields?.prepare('adjustmentFees', adjustmentSheet(draft), adjustmentSheet(base), body.fees);
  }
  if (
    !draft.fees.length &&
    (base.fees.length > 0 || (draft.extraFee !== base.extraFee && displayDecimal(draft.extraFee) !== displayDecimal(base.extraFee)))
  ) {
    if (!access.extraFee || !valid(draft.extraFee)) return error('请填写非负附加费用，最多 8 位小数');
    body.extraFee = displayDecimal(draft.extraFee);
  }
  if (draft.contractText !== base.contractText) {
    if (!access.contractText || draft.contractText.length > 20000) return error('请核对合同正文权限及长度', 'contract');
    body.contractText = draft.contractText;
  }
  for (const [index, row] of draft.lines.entries()) {
    const old = base.lines[index];
    const label = '第 ' + (index + 1) + ' 行';
    if (!old || old.lineId !== row.lineId) return error('原单明细已变化，请刷新后重试');
    const update: AdjustmentLine = { lineId: row.lineId };
    if (displayDecimal(old.quantity) !== displayDecimal(row.quantity)) {
      if (!access.quantity || !valid(row.quantity) || !validQuantity(row.quantity)) return error(label + '目标数量须大于零，最多 8 位小数');
      if (occupied(row) && new Decimal(displayDecimal(row.quantity)).lt(row.minimum!)) return error(label + '目标数量不能低于已占用量');
      update.quantity = displayDecimal(row.quantity);
    }
    if (draftValue(old.crafts) !== draftValue(row.crafts)) {
      const invalid = (message: string, craft?: Craft) => error(label + message, 'crafts', row.lineId, craft);
      if (row.crafts.length > 60) return invalid('工序最多 60 项');
      if (!access.crafts || row.lineType !== 'OUTPUT' || occupied(row)) return invalid('不允许调整工序');
      const names = new Set<string>();
      update.crafts = [];
      for (const craft of row.crafts) {
        const name = craft.name?.trim();
        if (!name || name.length > 80 || names.has(name)) return invalid('工序名称必填、不能重复且最多 80 字', craft);
        if (!valid(craft.price)) return invalid('工价须为非负数，最多 8 位小数', craft);
        names.add(name);
        update.crafts.push({ id: craft.id, name, price: displayDecimal(craft.price) });
      }
      fields?.prepare('adjustmentCrafts', { adjustmentCrafts: row.crafts }, { adjustmentCrafts: old.crafts }, update.crafts);
      if (row.crafts.length && !valid(unitPrice(row))) return invalid('工价合计超出单价范围');
    }
    if (!row.crafts.length && displayDecimal(row.price) !== displayDecimal(old.price)) {
      if (!access.price || occupied(row) || !valid(row.price)) return error(label + '不允许调价或单价格式错误');
      update.price = displayDecimal(row.price);
    }
    if (update.quantity != null || update.price != null || update.crafts) body.lines.push(update);
  }
  const changed = draftValue(base.installments) !== draftValue(draft.installments);
  if (changed) {
    if (!access.installments || draft.installments.length > 60) return error('请核对分期修改权限和期数，最多 60 期', 'terms');
    let previous = '';
    for (const [index, term] of draft.installments.entries()) {
      if (!term.date || term.date < '1000-01-01' || dayjs(term.date).format('YYYY-MM-DD') !== term.date || term.date <= previous)
        return error('第 ' + (index + 1) + ' 期请填写日期，按先后顺序排列', 'terms');
      if (!valid(term.amount) || !validQuantity(term.amount) || (term.note?.length ?? 0) > 200)
        return error('第 ' + (index + 1) + ' 期金额须大于零，备注最多 200 字', 'terms');
      previous = term.date;
    }
    if (!access.currency && [...base.installments, ...draft.installments].some((item) => item.currencyId))
      return error('修改含币种的分期须有币种修改和汇率查看权限', 'terms');
    body.installments = draft.installments.map(({ id, date, amount, note, currencyId }) => ({
      id,
      date,
      amount: displayDecimal(amount),
      note: note?.trim(),
      ...(currencyId ? { currencyId } : {}),
    }));
    fields?.prepare('adjustmentTerms', adjustmentSheet(draft), adjustmentSheet(base), body.installments);
  }
  if (draft.installments.length && access.view('installmentAmount') && displayDecimal(amount(draft)) !== total(draft.installments, 'amount')) {
    return error('分期合计须等于调整后总金额，请核对产出单价和费用', 'terms');
  }
  if (!body.lines.length && body.extraFee == null && body.contractText == null && !body.contractFiles && !body.fees && !changed)
    return error('请至少调整一项明细、费用、合同或分期');
  return { body };
}
