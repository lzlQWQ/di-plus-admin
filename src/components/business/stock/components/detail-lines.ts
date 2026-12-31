import { toRaw } from 'vue';
import Decimal from 'decimal.js';
import type { Kind, Line, Option } from '/@/api/business/stock/stock-api';
import { displayDecimal } from '/@/lib/decimal';

const Exact = Decimal.clone({ precision: 80 });
export function text(value: unknown) {
  return typeof value === 'string' ? value : undefined;
}
// 单头和子行的主键不可互换。候选携带的单头键只做展示，单独保存，不进入草稿、复制载荷或提交体。
const parentKeys = { salesLineId: 'salesOrderId', sourceLineId: 'sourceDocumentId', mpsLineId: 'mpsId' } as const;
type SourceLine = keyof typeof parentKeys;
type PickedLine = { line?: string; parent?: string; orderPrice?: string };
const selectedParents = new WeakMap<Line, Partial<Record<SourceLine, PickedLine>>>();

export function stockParentId(row: Line, field: SourceLine) {
  const line = text(row[field]);
  if (!line) return;
  const picked = selectedParents.get(toRaw(row))?.[field];
  if (picked) return line === picked.line ? picked.parent : undefined;
  return text(row[parentKeys[field]]);
}

// 候选价仅随当前真实销售行或配货行展示，不按 SKU 推算。重选后不得再回退到旧详情的参考价。
export function stockSalesPrice(row: Line) {
  if (!row.skuId || !row.lotId || !!row.sourceLineId === !!row.salesLineId) return;
  const field = row.sourceLineId ? 'sourceLineId' : 'salesLineId';
  if (!stockParentId(row, field)) return;
  const picked = selectedParents.get(toRaw(row))?.[field];
  return picked ? picked.orderPrice : text(row.salesOrderPrice);
}

export function rememberStockParent(row: Line, field: SourceLine, option?: Line) {
  const raw = toRaw(row);
  const links = selectedParents.get(raw) ?? {};
  const line = text(row[field]);
  links[field] = {
    line,
    parent: line && option
      ? option[field] === line ? stockParentId(option, field) : option.value === line ? text(option[parentKeys[field]]) : undefined
      : undefined,
  };
  const picked = links[field];
  if (field !== 'mpsLineId' && picked?.parent && option && option.skuId === row.skuId) {
    picked.orderPrice = option[field] === line ? stockSalesPrice(option) : text(option.salesOrderPrice);
  }
  selectedParents.set(raw, links);
}

export function copyStockParents(source: Line, target: Line) {
  for (const field of Object.keys(parentKeys) as SourceLine[]) {
    if (target[field]) rememberStockParent(target, field, source);
  }
}

// 候选批次和单据明细共用配码说明。后端可能已把颜色、尺码并入含品牌、子款号的完整规格名。
export function stockVariants(row: Line, visible: (key: string) => boolean, labels: Record<string, string>) {
  const sku = row.skuId && visible('skuId') ? text(row.skuName)?.trim() ?? '' : '';
  const parts = new Set(sku.split(/\s*·\s*|\s+\/\s+/).filter(Boolean));
  const extra = ['po', 'color', 'size', 'spec'].filter(key =>
    visible(key) && row[key] != null && row[key] !== '' && (!['color', 'size'].includes(key) || !parts.has(text(row[key])?.trim() ?? ''))
  );
  return [sku, ...extra.map(key => labels[key] + ' ' + row[key])].filter(Boolean).join(' · ');
}

export function salesReference(label: string) {
  const matched = /^(.+?)\s*·\s*(第\s*\d+\s*行)(?:\s*·|$)/.exec(label);
  return matched ? matched[1] + '\n' + matched[2] : label;
}
function number(value: unknown) {
  const s = displayDecimal(value);
  return /^-?\d+(?:\.\d+)?$/.test(s) ? new Exact(s) : undefined;
}
export function amount(row: Line) {
  const count = number(row.quantity),
    price = number(row.price);
  if (count && price) return count.times(price).toDecimalPlaces(10, Decimal.ROUND_HALF_UP).toFixed();
}
export function difference(row: Line) {
  const count = number(row.quantity),
    book = number(row.bookQuantity);
  if (count && book) return count.minus(book).toFixed();
}
export function total(rows: Line[], read: (row: Line) => unknown) {
  if (!rows.length) return;
  let sum = new Exact(0);
  for (const row of rows) {
    const n = number(read(row));
    if (!n) return;
    sum = sum.plus(n);
  }
  return sum.toFixed();
}
export function quantityTitle(kind: Kind) {
  return {
    toolin: '入库量',
    toolout: '出库量',
    tooltransfer: '调拨量',
    toolcount: '实盘数',
    consumein: '入库量',
    consumeout: '出库量',
    consumetransfer: '调拨量',
    consumecount: '实盘数',
    count: '实盘数',
    adjust: '调整量（±）',
    safety: '下限',
    frame: '登记数量',
    roll: '本卷数量',
    transfer: '调拨量',
    otherin: '入库量',
    selfin: '本次入库量',
    otherout: '出库量',
    sale: '销售数量',
    factoryreject: '退厂数量',
    allocate: '配货数量',
    salereturn: '退货数量',
  }[kind];
}
export function numberIssue(kind: Kind, key: string, value: unknown) {
  // 实收匹数保存为正 Long。按原文校验，不能把小数或越界值格式化后作为整数通过。
  if (kind === 'selfin' && key === 'rollCount') {
    const digits = String(value).replace(/^0+/, '');
    if (!/^[1-9]\d{0,18}$/.test(digits) || new Exact(digits).gt('9223372036854775807')) return '须为不超过 9223372036854775807 的正整数';
    return;
  }
  const v = displayDecimal(value);
  if (!/^-?\d{1,26}(?:\.\d{1,10})?$/.test(v)) return '最多 26 位整数、10 位小数';
  const n = new Exact(v);
  if (key === 'quantity' && kind === 'adjust') return n.isZero() ? '不能为零，正数调增、负数调减' : undefined;
  if (key === 'quantity' && !kind.endsWith('count') && kind !== 'safety') return n.lte(0) ? '必须大于零' : undefined;
  if (n.lt(0)) return '不能为负数';
}
export function reversedBounds(row: Line) {
  const min = number(row.quantity),
    max = number(row.upperQuantity);
  return !!(min && max && max.lt(min));
}
export type LotChoice = Option & { take?: string; sourceLimit?: string };
// 库存批次已扣原草稿，先冲回原行。转单候选已排除本单，只扣当前拆行。
export function choices(
  kind: Kind,
  options: Option[],
  rows: Line[],
  before: Line[],
  visible: (key: string, row?: Line) => boolean,
  sourceLine = kind === 'salereturn'
): LotChoice[] {
  const pending = new Map<string, Decimal>();
  const count = kind.endsWith('count'),
    signed = kind === 'adjust';
  function reserve(lines: Line[], sign: number) {
    for (const row of lines) {
      // 承接配货的出库行消耗配货单余量，不能再从直接出库的批次可用量扣除或回加。
      if (!sourceLine && kind === 'sale' && row.sourceLineId) continue;
      const lot = text(sourceLine ? row.sourceLineId : kind === 'selfin' ? row.progressId : row.lotId),
        q = number(row.quantity);
      if (lot && q) pending.set(lot, (pending.get(lot) ?? new Exact(0)).plus(q.times(sign)));
    }
  }
  if (!count && !signed && visible('available')) {
    if (kind !== 'selfin' && !sourceLine) reserve(before, -1);
    reserve(rows, 1);
  }
  return options.flatMap((option) => {
    if (count && rows.some((r) => r.lotId === option.value)) return [];
    const current = visible('available', option) ? number(option.available) : undefined;
    const available = current?.minus(pending.get(option.value) ?? 0);
    if (!count && !signed && available?.lte(0)) return [];
    return [
      {
        ...option,
        balance: visible('balance', option) ? option.balance : undefined,
        available: available?.toFixed(),
        // 报工总参考量须保留扣除本单拆行前的值，不能把选择器的剩余量再扣一次。
        sourceLimit: sourceLine || kind === 'selfin' ? current?.toFixed() : undefined,
      },
    ];
  });
}
// 不覆盖手填量。依次填满选中批次，最后一批按订单余量截取。
export function quotaTakes(rows: LotChoice[], quota: string) {
  let remaining = new Exact(quota);
  const result = new Map<LotChoice, string>();
  for (const row of rows) {
    if (!row.take) continue;
    if (numberIssue('allocate', 'quantity', row.take)) return result;
    remaining = remaining.minus(row.take);
  }
  for (const row of rows) {
    const available = number(row.available);
    if (row.take || !available?.gt(0) || !remaining.gt(0)) continue;
    const take = Exact.min(available, remaining);
    result.set(row, take.toFixed());
    remaining = remaining.minus(take);
  }
  return result;
}

export function exceeds(row: LotChoice) {
  const q = number(row.take),
    limit = number(row.available);
  return !!(q && limit && q.gt(limit));
}

// 选取后仍允许改量、复制拆行。按整单合计校验最近一次授权查询的上限，最终额度由服务端复核。
export function overSourceLimit(lines: Line[], limits: ReadonlyMap<string, string>) {
  const used = new Map<string, Decimal>();
  for (const row of lines) {
    const id = text(row.sourceLineId);
    if (!id || !limits.has(id)) continue;
    const quantity = number(row.quantity);
    if (!quantity) continue;
    const count = (used.get(id) ?? new Exact(0)).plus(quantity);
    if (count.gt(limits.get(id)!)) return row;
    used.set(id, count);
  }
}
export function fromLot(kind: Kind, source: LotChoice, visible: (key: string) => boolean, sourceLine = kind === 'salereturn') {
  const row: Line = { quantity: source.take };
  if (sourceLine) {
    row.sourceLineId = source.value;
    row.sourceLineName = source.sourceLineName || source.label;
    if (visible('lotId')) {
      row.lotId = source.lotId;
      row.lotName = source.lotName;
    }
    if (kind === 'salereturn' && visible('price')) row.price = source.price;
  } else if (kind === 'selfin') {
    row.progressId = source.value;
    row.progressName = source.label;
  } else {
    row.lotId = source.value;
    row.lotName = source.lotName || source.label;
  }
  if (kind.endsWith('count')) {
    row.eventMark = source.eventMark;
    if (visible('bookQuantity') && visible('balance')) row.bookQuantity = source.balance;
  }
  for (const key of ['styleId', 'skuId', 'materialId', 'binId', 'mpsLineId', 'po', 'color', 'size', 'spec', 'unit']) {
    if (kind === 'selfin' && ['materialId', 'binId', 'spec'].includes(key)) continue;
    // 仅制单已明确子款规格时自动带入，普通报工仍由库管选择规格。
    if (kind === 'selfin' && key === 'skuId' && (!source.mpsLineId || !visible('mpsLineId'))) continue;
    if (!visible(key) || source[key] == null) continue;
    row[key] = source[key];
    if (key.endsWith('Id')) {
      const name = key.replace(/Id$/, 'Name');
      row[name] = source[name];
    }
  }
  if (kind === 'selfin' && row.mpsLineId && row.skuId) row.skuPinned = true;
  if (row.materialId) row.materialType = source.materialType;
  copyStockParents(source, row);
  return row;
}

type RollValue = { barcode: string; quantity?: string };
// 盘点手持机导出的两列清单按原行定位，空实盘量与明确盘空的零不同。整框不能把同一数量分摊给各批次。
export function parseCountCodes(input: string, frame: boolean, capacity: number): { issue?: string; entries: RollValue[] } {
  const entries: RollValue[] = [];
  const codes = new Set<string>();
  const reject = (issue: string) => ({ entries: [], issue });
  for (const [index, line] of input.split(/\r\n?|\n/).entries()) {
    if (!line.trim()) continue;
    const cells = line.split('\t').map((value) => value.trim());
    const [barcode, quantity] = cells;
    const prefix = '第 ' + (index + 1) + ' 行，';
    if (cells.length > (frame ? 1 : 2)) return reject(prefix + (frame ? '每行只填一个框码' : '只需条码和实盘数量两列'));
    if (!barcode || barcode.length > (frame ? 100 : 160)) return reject(prefix + (frame ? '请填写 1 至 100 字的框码' : '请填写 1 至 160 字的条码'));
    if (codes.has(barcode)) return reject(prefix + '条码重复，请核对原始清单');
    if (frame && entries.length >= 50) return reject('每次最多带入 50 个框，请分批操作');
    if (entries.length >= capacity) return reject('本单剩余 ' + capacity + ' 行，请分单盘点');
    if (quantity) {
      const issue = numberIssue('count', 'quantity', quantity);
      if (issue) return reject(prefix + '实盘数量' + issue);
    }
    codes.add(barcode);
    entries.push({ barcode, quantity: quantity ? displayDecimal(quantity) : undefined });
  }
  return entries.length ? { entries } : reject('请先粘贴扫码清单');
}

// 同一批次的卷号支持扫码、单列粘贴或“卷号 + 数量”两列粘贴。整批检查通过后才改表单。
export function parseRolls(input: string, existing: Line[], reuse: boolean): { issue?: string; entries: RollValue[] } {
  const entries: RollValue[] = [];
  const codes = new Set(existing.map((row) => text(row.barcode)?.trim()).filter(Boolean));
  const reject = (issue: string) => ({ entries: [], issue });
  const lines = input.split(/\r\n?|\n/).filter((line) => line.trim());
  if (!lines.length) return reject('请扫描或填写卷号');
  if (lines.length + existing.length - (reuse ? 1 : 0) > 500) return reject('每单最多 500 行明细，请分单录入');
  for (const line of lines) {
    const cells = line.split('\t').map((value) => value.trim());
    const [barcode, quantity] = cells;
    const prefix = '粘贴第 ' + (entries.length + 1) + ' 行，';
    if (cells.length > 2 || !barcode || barcode.length > 200) return reject(prefix + '请按卷号、数量两列填写，卷号最多 200 字');
    if (codes.has(barcode)) return reject(prefix + '卷号重复');
    if (quantity) {
      const issue = numberIssue('roll', 'quantity', quantity);
      if (issue) return reject(prefix + '数量' + issue);
    }
    codes.add(barcode);
    entries.push({ barcode, quantity: quantity ? displayDecimal(quantity) : undefined });
  }
  return { entries };
}
