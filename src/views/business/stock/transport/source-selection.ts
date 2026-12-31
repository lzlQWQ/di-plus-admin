import type { Candidate, DocumentRow, Line } from '/@/api/business/stock/transport/transport-model';
import { allowedSources } from '/@/constants/business/stock/transport/transport-const';
import { compareNumber, displayDecimal } from '/@/lib/decimal';
import type { Id } from '/@/types/id';

export const lineLimit = 50;

export interface SourceContext {
  kind: NonNullable<DocumentRow['kind']>;
  type: NonNullable<Line['sourceType']>;
  warehouseId?: Id;
}

export function sourceContext(doc: DocumentRow, type: Line['sourceType']): SourceContext | undefined {
  if (!doc.kind || !type || !allowedSources[doc.kind].includes(type)) return;
  const requiresWarehouse = doc.kind === 'BOOKING' || doc.kind === 'INBOUND';
  if (requiresWarehouse && !doc.warehouseId) return;
  return { kind: doc.kind, type, warehouseId: requiresWarehouse ? doc.warehouseId : undefined };
}

export function sourceLine(lines: readonly Line[], type: SourceContext['type'], id: Id) {
  return lines.find((row) => row.sourceType === type && row.sourceId === id);
}

// 建议量包含原草稿已占的部分，移除后重新带入同一来源仍按原键和数量恢复。
export function suggestedQuantity(item: Candidate, prior?: Line) {
  return prior ? prior.quantity : item.visibleRemaining ?? item.available;
}

export function available(item: Candidate, prior?: Line) {
  if (!item.value || !item.label?.trim() || compareNumber(displayDecimal(item.available), 0) !== 1) return false;
  if (prior) return true;
  const quantity = suggestedQuantity(item);
  return compareNumber(displayDecimal(quantity), 0) === 1 && compareNumber(quantity, item.available) !== 1;
}

export function sameSource(old: Candidate, current: Candidate) {
  return old.value === current.value && old.label === current.label &&
    displayDecimal(old.available) === displayDecimal(current.available) &&
    displayDecimal(old.visibleRemaining) === displayDecimal(current.visibleRemaining) &&
    old.sourceParentKind === current.sourceParentKind && old.sourceParentId === current.sourceParentId &&
    old.itemId === current.itemId && old.skuId === current.skuId &&
    old.saleId === current.saleId && old.saleNumber === current.saleNumber;
}
