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
  status?: string;
  mark?: string;
  capacity?: number;
  quantity?: number;
  createTime?: string;
  boxes?: Box[];
  extensions?: Values;
};
export type Label = { code: string; text: string; detail?: string };

export function packingLabels(plan: Plan, units: boolean): Label[] {
  if (plan.status === 'CANCELLED') return [];
  return (plan.boxes ?? []).flatMap<Label>((box) => {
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
}

export function scanList(text: string) {
  return text
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}
