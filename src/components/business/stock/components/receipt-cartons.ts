import Decimal from 'decimal.js';
import { displayDecimal } from '/@/lib/decimal';
import type { Line } from '/@/api/business/stock/stock-api';
import { numberIssue, text } from '/@/components/business/stock/components/detail-lines';

const Exact = Decimal.clone({ precision: 80 });

export interface CartonSource {
  key: string;
  position: number;
  report: string;
  progressId: string;
  styleId?: string;
  skuId?: string;
  binId?: string;
  dispatchId?: string;
  product: string;
  destination: string;
  original?: string;
  limit?: string;
  reserved?: string;
}
export interface CartonInput {
  key: string;
  boxes: string | null;
  perBox: string | null;
}

// 同一报工可以按批号、货位拆成多行。只合并计算参考量，不合并原行、不推断已保存草稿的实时余量。
export function cartonSources(
  lines: readonly Line[],
  selected: ReadonlySet<string>,
  rowKey: (row: Line) => string,
  view: (key: string, row: Line) => boolean,
  limits: ReadonlyMap<string, string>
): CartonSource[] {
  const other = new Map<string, Decimal>();
  const result: CartonSource[] = [];
  lines.forEach((row, index) => {
    const key = rowKey(row);
    const progressId = text(row.progressId);
    if (!progressId || !view('progressId', row) || !view('quantity', row)) return;
    if (!selected.has(key)) {
      const value = displayDecimal(row.quantity);
      if (!numberIssue('selfin', 'quantity', value)) other.set(progressId, (other.get(progressId) ?? new Exact(0)).plus(value));
      return;
    }
    const label = (field: string, title = '') => {
      const value = view(field, row) ? text(row[field.replace(/Id$/, 'Name')]) : undefined;
      return value ? title + value : undefined;
    };
    result.push({
      key,
      position: index + 1,
      progressId,
      // 仅保留原明细允许查看的引用键。试算输入和实际回填仍然只有箱数、配比与件数。
      styleId: view('styleId', row) ? text(row.styleId) : undefined,
      skuId: view('skuId', row) ? text(row.skuId) : undefined,
      binId: view('binId', row) ? text(row.binId) : undefined,
      dispatchId: view('dispatchId', row) ? text(row.dispatchId) : undefined,
      report: label('progressId') || '—',
      product: [label('styleId'), label('po', 'PO '), label('color'), label('size'), label('skuId')].filter(Boolean).join(' · '),
      destination: [label('binId'), label('batch', '批号 '), label('dispatchId', '交接 ')].filter(Boolean).join(' · '),
      original: text(row.quantity),
      limit: view('available', row) ? limits.get(progressId) : undefined,
    });
  });
  if (result.length !== selected.size || new Set(result.map((row) => row.key)).size !== result.length) return [];
  for (const row of result) {
    if (row.limit) row.reserved = other.get(row.progressId)?.toFixed() ?? '0';
  }
  return result;
}

export function cartonInteger(value: string | null) {
  const normalized = displayDecimal(value);
  return /^\d{1,26}$/.test(normalized) && /[1-9]/.test(normalized);
}

// 在原始选中顺序上按稳定行键校验和重算。调用方仅在整批都通过时回填变化的数量。
export function cartonPreview(sources: readonly CartonSource[], entries: readonly CartonInput[]) {
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  const totals = new Map<string, Decimal>();
  let total = new Exact(0);
  const rows = sources.map((row) => {
    const input = byKey.get(row.key);
    let issue = '';
    let quantity = '';
    if (!input || !cartonInteger(input.boxes) || !cartonInteger(input.perBox)) {
      issue = '箱数和每箱件数都应为正整数';
    } else {
      quantity = new Exact(input.boxes!).times(input.perBox!).toFixed();
      if (numberIssue('selfin', 'quantity', quantity)) issue = '件数超过 26 位，请减少箱数或每箱件数';
      else {
        total = total.plus(quantity);
        const prior = totals.get(row.progressId) ?? new Exact(row.reserved ?? 0);
        totals.set(row.progressId, prior.plus(quantity));
      }
    }
    return { ...row, quantity, issue, changed: !!quantity && quantity !== displayDecimal(row.original), excess: '' };
  });
  // 超量只作提醒。报工、制单、自制与外协共用额度、交接签收量均须在原保存流程重新锁定核验。
  for (const row of rows) {
    const used = totals.get(row.progressId);
    if (used && row.limit && used.gt(row.limit)) row.excess = used.minus(row.limit).toFixed();
  }
  const first = rows.find((row) => row.issue);
  const invalid = !rows.length || entries.length !== rows.length || byKey.size !== rows.length || new Set(rows.map((row) => row.key)).size !== rows.length;
  const issue = invalid ? '选择已变化，请重新勾选入库明细' : first ? '第 ' + first.position + ' 行' + first.issue
    : numberIssue('selfin', 'quantity', total.toFixed()) ? '试算合计超过 26 位，请分单录入' : '';
  const changes = rows.filter((row) => row.changed);
  return { rows, issue, total: total.toFixed(), changes };
}
