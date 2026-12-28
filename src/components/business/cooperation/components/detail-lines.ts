import Decimal from 'decimal.js';
import type { Line, Option } from '/@/api/business/cooperation/cooperation-api';
import { displayDecimal } from '/@/lib/decimal';

const Exact = Decimal.clone({ precision: 80 });

export function text(value: unknown) {
  return typeof value === 'string' ? value : undefined;
}

export function sizedOutput(row: Line) {
  return row.lineType === 'OUTPUT' && !!row.styleId && !!text(row.size)?.trim();
}

type SizeGroup = {
  key: string;
  first: Line;
  number: number;
  bySize: Map<string, Line>;
  lines: Line[];
};

// 横向配码只索引原纵向明细。相同维度的第 N 个同码进入第 N 行，保留独立来源和行主键。
export function sizeMatrix(rows: Line[], rowKey: (row: Line) => string, byBin = false) {
  const groups: SizeGroup[] = [];
  const sizes = new Map<string, Line[]>();
  const dimension = new Map<string, SizeGroup[]>();
  const included: Line[] = [];
  rows.forEach((row, index) => {
    if (!sizedOutput(row)) return;
    const size = text(row.size)!.trim();
    const key = JSON.stringify([
      row.styleId,
      text(row.po)?.trim() || '',
      text(row.color)?.trim() || '',
      displayDecimal(row.price),
      byBin ? row.binId : null,
    ]);
    if (!dimension.has(key)) dimension.set(key, []);
    const bucket = dimension.get(key)!;
    let group = bucket.find((current) => !current.bySize.has(size));
    if (!group) {
      group = { key: rowKey(row), first: row, number: index + 1, bySize: new Map(), lines: [] };
      bucket.push(group);
      groups.push(group);
    }
    group.bySize.set(size, row);
    group.lines.push(row);
    if (!sizes.has(size)) sizes.set(size, []);
    sizes.get(size)!.push(row);
    included.push(row);
  });
  return { groups, sizes, included };
}

export function validQuantity(value: unknown, limit?: unknown) {
  const number = displayDecimal(value);
  if (!/^\d+(?:\.\d+)?$/.test(number) || !new Exact(number).gt(0)) return false;
  return limit == null || new Exact(number).lte(displayDecimal(limit));
}

// 损耗和实耗共享同一笔发料剩余量，任一可为零。未授予损耗权限时不补算历史值。
export function validConsumption(quantity: unknown, loss: unknown, limit?: unknown) {
  const actual = displayDecimal(quantity);
  const waste = loss == null || loss === '' ? '0' : displayDecimal(loss);
  if (![actual, waste].every((v) => /^\d+(?:\.\d+)?$/.test(v))) return false;
  return validQuantity(new Exact(actual).plus(waste).toFixed(), limit);
}

export function total(rows: Line[], field: string, extra?: string) {
  return rows.reduce((sum, row) => sum.plus(text(row[field]) || '0').plus((extra && text(row[extra])) || '0'), new Exact(0)).toFixed();
}

// 单行金额按后端 8 位四舍五入。缺价时不展示部分合计，避免将缺价误读成零元。
export function lineAmount(row: Line) {
  if (!validQuantity(row.quantity) || row.price == null || row.price === '') return;
  return new Exact(displayDecimal(row.quantity)).times(displayDecimal(row.price)).toDecimalPlaces(8, Decimal.ROUND_HALF_UP).toFixed();
}

export function outputAmount(rows: Line[], fee?: string) {
  let amount = new Exact(fee || '0');
  let outputs = 0;
  for (const row of rows) {
    if (row.lineType === 'BOM') continue;
    const value = lineAmount(row);
    if (value == null) return;
    amount = amount.plus(value);
    outputs++;
  }
  return outputs ? amount.toFixed() : undefined;
}

export function sourceChoices(options: Option[], rows: Line[], field: string, previous: Line[] = []) {
  // 原草稿已占用，先冲回原量再扣当前全部行，包含拆批、改量及删行。工序或来源切换后不冲回旧额度。
  const pending = new Map<string, Decimal>();
  function apply(items: Line[], sign: number) {
    for (const row of items) {
      const key = text(row[field]);
      if (!key) continue;
      for (const value of [row.quantity, row.lossQuantity]) {
        if (validQuantity(value)) pending.set(key, (pending.get(key) ?? new Exact(0)).plus(new Exact(displayDecimal(value)).times(sign)));
      }
    }
  }
  apply(previous, -1);
  apply(rows, 1);
  return options.flatMap((option) => {
    const available = option.available == null ? undefined : new Exact(displayDecimal(option.available)).minus(pending.get(option.value) ?? 0);
    if (available?.lte(0)) return [];
    return [{ ...option, available: available?.toFixed(), take: available?.toFixed() }];
  });
}

export function fromSource(option: Option, field: string, writable: (field: string) => boolean, visible: (field: string) => boolean) {
  const row: Line = {};
  if (writable('lineType')) row.lineType = 'OUTPUT';
  if (writable(field)) {
    row[field] = option.value;
    row[field.replace(/Id$/, 'Name')] = option.label;
  }
  if (writable('quantity')) row.quantity = option.take;
  if (visible('lossQuantity') && writable('lossQuantity') && option.lossQuantity != null) row.lossQuantity = option.lossQuantity;
  for (const key of ['styleId', 'skuId', 'materialId', 'po', 'color', 'size', 'spec', 'price']) {
    if (!visible(key) || !writable(key) || option[key] == null) continue;
    row[key] = option[key];
    if (key.endsWith('Id')) {
      const label = key.replace(/Id$/, 'Name');
      row[label] = option[label];
    }
  }
  return row;
}
