import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { operations } from '/@/constants/business/stock/packing/packing-const';
import type { DocumentRow } from '/@/api/business/stock/stock-api';
import { displayDecimal } from '/@/lib/decimal';

export type PackingAction = keyof typeof operations;
export type PackingKind = 'sale' | 'selfin' | 'otherin';
export type Piece = { id: Id; pieceCode?: string; sku?: string; itemId?: Id; skuId?: Id; packed?: boolean; stopped?: boolean };
export type Box = {
  id: Id;
  boxCode?: string;
  boxStatus?: string;
  quantity?: number;
  openCount?: number;
  weight?: string;
  pieces?: Piece[];
  rowExtensions?: Values;
};
export type Plan = {
  id: Id;
  version: number;
  number?: string;
  kind?: PackingKind;
  documentId?: Id;
  documentNumber?: string;
  bundleCode?: string;
  status?: string;
  mark?: string;
  capacity?: number;
  quantity?: number;
  createTime?: string;
  boxes?: Box[];
  extensions?: Values;
};
export type Label = { code: string; text: string; detail?: string; itemId?: Id };
export type BundleAction = 'combine' | 'uncombine';

/** 只核对所选单据已获准展示的明细。整单权限、数量及版本仍以服务端锁定结果为准。 */
export function packingSourceIssue(selected: DocumentRow, detail: DocumentRow) {
  if (!selected.id || selected.id !== detail.id || selected.version == null || selected.version !== detail.version ||
      !['DRAFT', 'APPROVED'].includes(detail.status ?? '')) return '来源单据已变化，请重新检索。';
  if (!detail.lines?.length) return '未取得可用明细，请核对来源单据和明细查看权限。';
  const unit = detail.lines[0].unit;
  let total = 0n;
  for (const [index, line] of detail.lines.entries()) {
    if (!line.skuId) return `第 ${index + 1} 行未取得品牌与子款规格，请核对来源单的成品规格及查看权限。`;
    if (!line.unit || line.unit !== unit) return '请核对计量单位及查看权限，只能选择所有明细单位相同的单据。';
    const quantity = displayDecimal(line.quantity);
    if (!/^[1-9]\d*$/.test(quantity)) return `第 ${index + 1} 行未取得有效件数，请核对来源数量是否为正整数及查看权限。`;
    total += BigInt(quantity);
    if (total > 5000n) return '单次装箱最多 5000 件，请选择其他单据。';
  }
  return '';
}

/** 来源单号按片段检索。必须复核实际类别和业务键，撤销的计划已释放。 */
export function activePacking(plans: Plan[], kind: PackingKind, doc: DocumentRow) {
  if (!doc.id || !doc.number?.trim()) return;
  return plans.find(row => !!row.id && row.kind === kind && row.documentId === doc.id &&
    row.documentNumber === doc.number && ['DRAFT', 'HELD', 'POSTED'].includes(row.status ?? ''));
}

export function bundleEligible(plans: Plan[], action: BundleAction) {
  if (plans.length < 2 || plans.length > 20 || new Set(plans.map((item) => item.id)).size !== plans.length) return false;
  const first = plans[0];
  if (!first.kind || !plans.every((item) => item.kind === first.kind)) return false;
  if (action === 'uncombine') return !!first.bundleCode && plans.every((item) => item.status === 'POSTED' && item.bundleCode === first.bundleCode);
  const total = plans.reduce((sum, item) => sum + (item.quantity ?? 0), 0);
  return plans.every((item) => item.status === 'DRAFT' && !item.bundleCode && !!item.quantity && !!item.capacity && total <= item.capacity);
}

export function packingLabels(plan: Plan, units: boolean): Label[] {
  if (plan.status === 'CANCELLED') return [];
  const labels = (plan.boxes ?? []).flatMap<Label>((box) => {
    if (!box.boxCode) return [];
    if (units)
      return (box.pieces ?? []).flatMap((item) =>
        item.pieceCode && item.stopped === false ? [{ code: item.pieceCode, text: box.boxCode!, detail: item.sku, ...(item.itemId ? { itemId: item.itemId } : {}) }] : []
      );
    return [
      {
        code: box.boxCode,
        text: [plan.number, plan.documentNumber, plan.mark].filter(Boolean).join(' · '),
        detail: box.quantity == null ? undefined : box.quantity + ' 件',
      },
    ];
  });
  if (!units && plan.bundleCode) labels.unshift({ code: plan.bundleCode, text: '合箱外箱贴' });
  return labels;
}

export function scanList(text: string) {
  return text
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}
