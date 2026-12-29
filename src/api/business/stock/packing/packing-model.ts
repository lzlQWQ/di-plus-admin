import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { operations } from '/@/constants/business/stock/packing/packing-const';

export type PackingAction = keyof typeof operations;
export type PackingKind = 'sale' | 'selfin' | 'otherin';
export type Piece = { id: Id; pieceCode?: string; sku?: string; packed?: boolean; stopped?: boolean };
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
export type Label = { code: string; text: string; detail?: string };
export type BundleAction = 'combine' | 'uncombine';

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
        item.pieceCode && item.stopped === false ? [{ code: item.pieceCode, text: box.boxCode!, detail: item.sku }] : []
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
