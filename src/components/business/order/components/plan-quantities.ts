import Decimal from 'decimal.js';
import type { Line, SheetRow } from '/@/api/business/order/order-api';
import { groupLines, ratioEdits } from './po-grid';

export const planKey = (r: SheetRow) => JSON.stringify([r.itemId, r.planName, r.po || '', r.color || '']);
export function previewPlan(rows: SheetRow[], lines: Line[], key: string, write: (field: string, line: Line) => boolean) {
  const plan = rows.filter((r) => planKey(r) === key),
    first = plan[0];
  if (!first?.itemId || !first.planName) throw new Error('请选择有款号和名称的方案');
  const targets = lines.filter((l) => l.itemId === first.itemId && (l.po || '') === (first.po || '') && (l.color || '') === (first.color || ''));
  if (groupLines(targets, true).length > 1) throw new Error('有多个配码组，请核对色号、交期和单价，改用订单数据逐组配码');
  const cells = new Map(targets.map((l) => [l.sizeName || '', l]));
  const ratios = new Map<string, string>();
  const oneValue = (k: string) => {
    const values = new Set(plan.map((r) => Number(r[k] || 0)).filter((v) => v !== 0));
    if (values.size > 1) throw new Error('同一方案各尺码的预下总数和包数需一致');
    return [...values][0] || 0;
  };
  const qty = oneValue('plannedQty');
  let packs = oneValue('packCount');
  let sum = new Decimal(0);
  for (const row of plan) {
    const size = String(row.sizeName || '');
    if (!size || ratios.has(size) || !row.ratio || !new Decimal(String(row.ratio)).gt(0)) throw new Error('请检查尺码重复、漏填或配比非正数');
    ratios.set(size, String(row.ratio));
    sum = sum.add(String(row.ratio));
  }
  if (!packs && qty > 0) packs = new Decimal(qty).div(sum).toNumber();
  if (!packs || !sum.times(packs).isInteger() || (qty && !sum.times(packs).eq(qty)))
    throw new Error('请核对预下总数、配比合计和包数，结果必须为整件');
  if (targets.length !== cells.size || ratios.size !== cells.size || [...ratios.keys()].some((k) => !cells.has(k)))
    throw new Error('请核对订单的款号、PO、颜色和尺码，每码需恰好一行');
  return ratioEdits({ key: 0, lines: targets, cells }, ratios, packs).map((e) => {
    const line = cells.get(e.size)!;
    if (!['quantity', 'ratio', 'ratioQty'].every((k) => write(k, line))) throw new Error('缺少数量、配比或套数修改权限');
    return { line, quantity: e.quantity, ratio: e.ratio, ratioQty: e.ratioQty };
  });
}
