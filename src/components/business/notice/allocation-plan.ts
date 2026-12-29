import Decimal from 'decimal.js';
import { displayDecimal } from '/@/lib/decimal';
import type { Id } from '/@/types/id';
import type { AllocationInput, Line, NoticeOption } from '/@/api/business/notice/notice-model';

// 兼容服务端 BigDecimal 的指数表示，按 decimal(24,8) 校验，合计时保留跨行进位。
const Qty = Decimal.clone({ precision: 40 });

function parse(value?: string) {
  const text = displayDecimal(value);
  if (/^\d{1,16}(?:\.\d{1,8})?$/.test(text)) return new Qty(text);
}

export function allocationPlan(lines: Line[], entries: AllocationInput[], availability: ReadonlyMap<Id, string | undefined>) {
  const totals = new Map<Id, Decimal>();
  const used = new Map<Id, Decimal>();
  const assigned = new Set<string>();
  const ids = new Set(lines.map((line) => line.id));
  let issue: { lineId?: Id; reason: string } | undefined;
  if (!lines.length || ids.has(undefined) || ids.size !== lines.length) issue = { reason: '通知明细不完整，请重新打开单据' };

  for (const entry of entries) {
    const { lineId, lotId } = entry;
    const key = lineId + '/' + lotId;
    const quantity = parse(entry.quantity);
    const limit = parse(availability.get(lotId));
    if (!ids.has(lineId) || !lotId || assigned.has(key)) {
      issue ??= { lineId, reason: '明细或批次发生变化，请重新选批' };
      continue;
    }
    assigned.add(key);
    if (!quantity?.gt(0)) {
      issue ??= { lineId, reason: '配库数量须大于零，最多 16 位整数、8 位小数' };
      continue;
    }
    totals.set(lineId, (totals.get(lineId) ?? new Qty(0)).add(quantity));
    const total = (used.get(lotId) ?? new Qty(0)).add(quantity);
    used.set(lotId, total);
    if (!limit) issue ??= { lineId, reason: '无法确认批次可用量，请刷新后重新选批' };
    else if (total.gt(limit)) issue ??= { lineId, reason: '同一批次跨行合计超过可用量，请调整配库数量' };
  }

  const remaining = new Map<Id, string>();
  let completed = 0;
  for (const { id, quantity } of lines) {
    const need = parse(quantity);
    if (!id || !need?.gt(0)) {
      issue ??= { lineId: id, reason: '无法确认通知数量，请核对单据' };
      continue;
    }
    const diff = need.minus(totals.get(id) ?? 0);
    remaining.set(id, diff.toFixed());
    if (diff.eq(0)) completed++;
    else issue ??= { lineId: id, reason: diff.gt(0) ? '还需分配 ' + diff.toFixed() : '超出通知数量 ' + diff.abs().toFixed() };
  }
  return { totals, used, remaining, completed, issue };
}

// 只追加当前搜索结果中尚未填写的批次，不覆盖手工数量。其他明细已选的量必须先扣除。
export function fillLine(lineId: Id, candidates: NoticeOption[], plan: ReturnType<typeof allocationPlan>, entries: AllocationInput[]) {
  const selected = new Set(entries.filter((entry) => entry.lineId === lineId).map((entry) => entry.lotId));
  const added: AllocationInput[] = [];
  let rest = parse(plan.remaining.get(lineId));
  if (!rest) return added;
  for (const { value: lotId, remaining } of candidates) {
    if (rest.lte(0)) break;
    if (!lotId || selected.has(lotId)) continue;
    const free = parse(remaining)?.minus(plan.used.get(lotId) ?? 0);
    if (!free?.gt(0)) continue;
    const quantity = Qty.min(free, rest);
    added.push({ lineId, lotId, quantity: quantity.toFixed() });
    selected.add(lotId);
    rest = rest.minus(quantity);
  }
  return added;
}

// 仅匹配当前需求行有权选取的批号，整列成功后才交给调用方追加。相同批号对应多个货位时不能替用户猜选。
export function scanLine(
  input: string,
  lineId: Id,
  candidates: NoticeOption[],
  plan: ReturnType<typeof allocationPlan>,
  entries: AllocationInput[]
): { added: AllocationInput[]; issue?: string } {
  const codes = input.split(/\r\n?|\n/).map((value) => value.trim()).filter(Boolean);
  if (input.includes('\t') || !codes.length || codes.length > 100) return { added: [], issue: '请粘贴一列批号，每次最多 100 个' };
  const selected = new Set(entries.filter((entry) => entry.lineId === lineId).map((entry) => entry.lotId));
  const ordered: NoticeOption[] = [];
  for (const [index, code] of codes.entries()) {
    const matches = candidates.filter((lot) => lot.label === code);
    if (code.length > 64 || matches.length !== 1 || selected.has(matches[0].value)) {
      return { added: [], issue: `第 ${index + 1} 个批号重复、超过 64 字或无法在当前结果中唯一匹配` };
    }
    selected.add(matches[0].value);
    ordered.push(matches[0]);
  }
  const added = fillLine(lineId, ordered, plan, entries);
  if (added.length !== codes.length || added.length + entries.length > 2000) {
    return { added: [], issue: '部分批次无可用量、已超出待配量或整单超过 2000 条分配，请核对后重扫' };
  }
  return { added: added.map((entry, index) => ({ ...entry, scanCode: codes[index] })) };
}
