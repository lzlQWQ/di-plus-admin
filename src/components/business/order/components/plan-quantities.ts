import Decimal from 'decimal.js';
import type { Line, SheetRow } from '/@/api/business/order/order-api';
import { groupLines, planEdits, quantityOf, ratioEdits, type EditContext, type MatrixEdit } from './po-grid';

export const planKey = (r: SheetRow) => JSON.stringify([r.itemId, r.planName, r.po || '', r.color || '']);

// 浏览候选时同屏保留已有配比。只在实际带入时按所选新增行核对上限。
export function appendPlanSizes(
  itemId: string, sizes: (string | { name: string; sizeId?: string })[], lines: Line[], existing: SheetRow[],
  preview = false, sourceIds?: WeakMap<SheetRow, string>
) {
  const name = (size: (typeof sizes)[number]) => typeof size === 'string' ? size : size.name;
  const available = new Set(sizes.map(name));
  if (!sizes.length || available.size !== sizes.length || [...available].some((value) => !value || value.length > 100))
    throw new Error('请核对已启用的款码，尺码名称不可为空或重复');
  const groups = new Map<string, SheetRow>();
  for (const line of lines) {
    if (line.itemId !== itemId) continue;
    if (!line.color || (line.sizeName && !available.has(line.sizeName))) throw new Error('请先核对单内款色和已启用尺码');
    const row: SheetRow = { itemId, planName: '款号尺码组', po: line.po, color: line.color };
    groups.set(planKey(row), row);
  }
  if (!groups.size) throw new Error('未找到所选款号的配码明细');
  const seen = new Map(existing.map((r) => [JSON.stringify([planKey(r), r.sizeName]), r]));
  const result: SheetRow[] = [];
  for (const [key, row] of groups) {
    for (const size of sizes) {
      const sizeName = name(size);
      const current = seen.get(JSON.stringify([key, sizeName]));
      if (current) {
        if (preview) result.push(current);
        continue;
      }
      const generated = { ...row, sizeName, ratio: '1' };
      if (preview && typeof size !== 'string' && size.sizeId) sourceIds?.set(generated, size.sizeId);
      result.push(generated);
      if (!preview && existing.length + result.length > 1000) throw new Error('生成后配比方案将超过 1000 行');
    }
  }
  return result;
}
function planGroup(rows: SheetRow[], lines: Line[], key: string, poCodes: string[]) {
  const plan = rows.filter((r) => planKey(r) === key),
    first = plan[0];
  if (!first?.itemId || !first.planName) throw new Error('请选择有款号和名称的方案');
  const targets = lines.filter((l) => l.itemId === first.itemId && (l.po || '') === (first.po || '') && (l.color || '') === (first.color || ''));
  if (groupLines(targets, true, poCodes).length > 1) throw new Error('有多个配码组，请核对色号、交期和单价，改用订单数据逐组配码');
  const cells = new Map(targets.map((l) => [l.sizeName || '', l]));
  const ratios = new Map<string, string>();
  const oneValue = (k: string) => {
    const values = new Set(plan.map((r) => Number(r[k] || 0)).filter((v) => v !== 0));
    if (values.size > 1) throw new Error('同一方案各尺码的预下总数、箱数和每箱包数需一致');
    return [...values][0] || 0;
  };
  const qty = oneValue('plannedQty');
  const boxes = oneValue('boxCount') || 1;
  const loose = new Map<string, number>();
  let extra = 0;
  let packs = oneValue('packCount');
  let sum = new Decimal(0);
  for (const row of plan) {
    const size = String(row.sizeName || '');
    if (!size || ratios.has(size) || !row.ratio || !new Decimal(String(row.ratio)).gt(0)) throw new Error('请检查尺码重复、漏填或配比非正数');
    ratios.set(size, String(row.ratio));
    const units = Number(row.looseQty || 0);
    if (!Number.isInteger(units) || units < 0 || units > 2147483647) throw new Error('每个尺码的散件数必须为非负整数');
    loose.set(size, units);
    extra += units;
    sum = sum.add(String(row.ratio));
  }
  if (!packs && qty > extra) packs = new Decimal(qty - extra).div(sum.times(boxes)).toNumber();
  if (
    !Number.isInteger(boxes) ||
    boxes <= 0 ||
    !Number.isInteger(packs) ||
    packs <= 0 ||
    !sum.times(packs * boxes).isInteger() ||
    (qty &&
      !sum
        .times(packs * boxes)
        .add(extra)
        .eq(qty))
  )
    throw new Error('请核对预下总数、配比合计、箱数、每箱包数和散件数，结果必须为整件');
  return { first, targets, cells, ratios, packs: packs * boxes, loose };
}

function withLoose(edits: MatrixEdit[], loose: Map<string, number>) {
  return edits.map((e) => ({ ...e, quantity: quantityOf(new Decimal(e.quantity).add(loose.get(e.size) || 0).toFixed()) }));
}

export function previewPlan(rows: SheetRow[], lines: Line[], key: string, write: (field: string, line: Line) => boolean, poCodes: string[] = []) {
  const { targets, cells, ratios, packs, loose } = planGroup(rows, lines, key, poCodes);
  if (targets.length !== cells.size || ratios.size !== cells.size || [...ratios.keys()].some((k) => !cells.has(k)))
    throw new Error('请核对订单的款号、PO、颜色和尺码，每码需恰好一行');
  return withLoose(ratioEdits({ key: 0, lines: targets, cells }, ratios, packs), loose).map((e) => {
    const line = cells.get(e.size)!;
    if (!['quantity', 'ratio', 'ratioQty'].every((k) => write(k, line))) throw new Error('缺少数量、配比或套数修改权限');
    return { line, quantity: e.quantity, ratio: e.ratio, ratioQty: e.ratioQty };
  });
}

// 同款同方案下按 PO、颜色分别配码。沿用配码矩阵的新增权限和复制规则，不删除未匹配行。
export function generatePlan(rows: SheetRow[], key: string, context: EditContext, poCodes: string[]) {
  const selected = rows.find((r) => planKey(r) === key);
  if (!selected?.itemId || !selected.planName) throw new Error('请先选择款号与配比方案');
  const groups = new Set(rows.filter((r) => r.itemId === selected.itemId && r.planName === selected.planName).map(planKey));
  const lines = context.lines.slice();
  const changes: MatrixEdit[] = [];
  const style = lines.find((l) => l.itemId === selected.itemId);
  if (!style) throw new Error('请先在订单中选择对应款号');
  let freshGroups = 0;
  for (const value of groups) {
    const { first, targets, cells, ratios, packs, loose } = planGroup(rows, context.lines, value, poCodes);
    if (!targets.length) {
      const base: Line = { itemId: style.itemId, itemCode: style.itemCode, itemName: style.itemName };
      if (!context.canAdd || !context.write('itemId', base)) throw new Error('没有新增款号明细权限');
      for (const k of ['po', 'color'] as const) {
        if (!first[k]) continue;
        if (!context.write(k, base)) throw new Error('没有新增 PO 或颜色权限');
        base[k] = String(first[k]);
      }
      lines.push(base);
      targets.push(base);
      freshGroups++;
    }
    changes.push(...withLoose(ratioEdits({ key: changes.length, lines: targets, cells }, ratios, packs), loose));
  }
  const { output } = planEdits(changes, { ...context, lines });
  return { output, groups: groups.size, freshGroups, added: output.length - context.lines.length, assigned: changes.length };
}
