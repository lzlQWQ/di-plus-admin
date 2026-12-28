import Decimal from 'decimal.js';
import { displayDecimal } from '/@/lib/decimal';
import type { Line, NoticeOption } from '/@/api/business/notice/notice-model';

const Qty = Decimal.clone({ precision: 36 });
export function quantityIssue(value?: string, remaining?: string) {
  const plain = displayDecimal(value);
  if (!/^\d{1,16}(?:\.\d{1,8})?$/.test(plain) || !/[1-9]/.test(plain)) return '请填写正数，最多 16 位整数、8 位小数';
  if (remaining != null && new Qty(plain).gt(remaining)) return '可通知数量仅剩 ' + displayDecimal(remaining);
}
export function sumQuantity(lines: Line[]) {
  if (!lines.length || lines.some((row) => quantityIssue(row.quantity))) return;
  return lines.reduce((sum, row) => sum.plus(row.quantity!), new Qty(0)).toFixed();
}
export function changed(current: object, before: object | undefined, keys: readonly string[]) {
  const patch: Record<string, string | null> = {};
  for (const key of keys) {
    const normalize = (s?: string | null) => (s?.trim() ? (key === 'quantity' ? displayDecimal(s.trim()) : s.trim()) : null);
    const value = normalize(Reflect.get(current, key));
    if (value !== normalize(before && Reflect.get(before, key))) patch[key] = value;
  }
  return patch;
}
export function fromDemand(option: NoticeOption, view: (key: string) => boolean): Line {
  const row: Line = { demand: option.value, demandLabel: option.label };
  if (view('materialId')) {
    row.materialId = option.materialId;
    row.materialIdLabel = option.materialIdLabel;
  }
  for (const key of ['spec', 'color', 'unit', 'remaining'] as const) if (view(key)) row[key] = option[key];
  if (row.remaining && !quantityIssue(row.remaining)) row.quantity = displayDecimal(row.remaining);
  return row;
}
