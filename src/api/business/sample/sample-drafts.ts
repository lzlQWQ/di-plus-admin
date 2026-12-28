import type { DocumentRow, Line, Option } from './sample-api';

export type ProductionSeed = {
  styleId: string;
  productionOrderId?: string;
  productionOrderVersion?: number;
  customerId?: string;
  dueDate?: string;
  lines?: { color?: string; size?: string }[];
};
export type SourceKind = 'quote' | 'progress' | 'capacity';

export function sampleVariants(lines: ProductionSeed['lines'], colors: Option[], sizes: Option[]) {
  const valid = new Map<string, Line>();
  for (const { color, size } of lines ?? []) {
    if (!colors.some((o) => o.id === color) || !sizes.some((o) => o.id === size)) continue;
    valid.set(JSON.stringify([color, size]), { color, size, quantity: '1' });
  }
  return [...valid.values()];
}

export const meaningful = (row: Line) => Object.values(row).some((value) => value != null && value !== '');
const empty = (value: unknown) => value == null || value === '';

/** 只补空值。已有用料按面辅料和规格精确匹配；不复制业务行主键、扩展列和计算金额。 */
export function quoteFill(draft: DocumentRow, from: DocumentRow, write: (key: string) => boolean, canSeeSpec = write('spec')) {
  const patch: DocumentRow = {};
  if (!draft.styleId || from.styleId !== draft.styleId || from.status !== 'APPROVED') return patch;
  for (const key of ['laborCost', 'otherCost', 'profitRate']) {
    if (write(key) && empty(draft[key]) && !empty(from[key])) patch[key] = from[key];
  }
  if (!canSeeSpec || !write('lines') || !from.lines?.length) return patch;
  const current = (draft.lines ?? []).filter(meaningful);
  const source = from.lines.filter((row) => row.materialId && row.materialName);
  if (!current.length) {
    if (!['materialId', 'quantity', 'price'].every(write)) return patch;
    const usable = source.filter((row) => !empty(row.quantity) && !empty(row.price) && (empty(row.spec) || write('spec')));
    if (usable.length)
      patch.lines = usable.map((row) => ({
        materialId: row.materialId,
        materialName: row.materialName,
        quantity: row.quantity,
        price: row.price,
        ...(write('spec') ? { spec: row.spec } : {}),
      }));
    return patch;
  }
  let changed = false;
  const filled = draft.lines?.map((row) => {
    const matches = source.filter((src) => src.materialId === row.materialId && (src.spec ?? '') === (row.spec ?? ''));
    if (matches.length !== 1) return row;
    const copy = { ...row };
    for (const key of ['quantity', 'price']) {
      if (!write(key) || !empty(row[key]) || empty(matches[0][key])) continue;
      changed = true;
      copy[key] = matches[0][key];
    }
    return copy;
  });
  if (changed) patch.lines = filled;
  return patch;
}

/** 只带入审核确认的计件信息，单价留给核价人员。 */
export function wageFill(draft: DocumentRow, from: DocumentRow, kind: Exclude<SourceKind, 'quote'>, rows: Line[]) {
  const existing = (draft.lines ?? []).filter(meaningful);
  const seen = new Set(existing.map((row) => row.workLineId));
  const first = rows[0];
  if (!first?.employeeId || !first.employeeName || !from.sourceId || !from.number || from.status !== 'APPROVED') return;
  if (draft.employeeId && draft.employeeId !== first.employeeId) return;
  const added: Line[] = [];
  for (const row of rows) {
    if (!row.id || seen.has(row.id) || row.employeeId !== first.employeeId || !row.quantity || (kind === 'progress' && !row.nodeName)) return;
    seen.add(row.id);
    added.push({
      workLineId: row.id,
      workLineName: from.number,
      sourceId: from.sourceId,
      sourceName: from.sourceName,
      workName: kind === 'progress' ? row.nodeName : '产能登记',
      quantity: row.quantity,
    });
  }
  return { employeeId: first.employeeId, employeeName: first.employeeName, lines: [...existing, ...added] };
}
