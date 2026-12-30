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

export function available(item: Candidate) {
  return !!item.value && !!item.label?.trim() && compareNumber(displayDecimal(item.available), 0) === 1;
}
