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

/** 手动参照已审排期填报。进度、工时须按实际另填，不继承派工单和问题行的主键。 */
export function scheduleSeed(source: DocumentRow, target: 'progress' | 'capacity', canSetWorkCode = false): DocumentRow | undefined {
  if (source.status !== 'APPROVED' || !source.sourceId || !source.sourceName || !source.lines?.length || source.lines.length > 500) return;
  const lines: Line[] = [];
  for (const { employeeId, employeeName, quantity, nodeId, nodeName, taskCode } of source.lines) {
    if (!employeeId || !employeeName || !quantity || (target === 'progress' && (!nodeId || !nodeName))) return;
    lines.push({
      employeeId,
      employeeName,
      quantity,
      ...(target === 'progress' ? { nodeId, nodeName } : {}),
      ...(canSetWorkCode && taskCode ? { workCode: taskCode } : {}),
    });
  }
  return { sourceId: source.sourceId, sourceName: source.sourceName, lines };
}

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

/** 按物料及规格双向唯一匹配。仅替换草稿含损耗单耗，采购价只补空值，保留原明细和动态值。 */
export function refreshUsage(lines: Line[], choices: Line[], selected: Line[], prices: boolean): Line[] | undefined {
  if (!selected.length) return;
  const output = [...lines];
  for (const source of selected) {
    if (!source.materialId || !source.quantity || !choices.includes(source)) return;
    const matches = (row: Line) => row.materialId === source.materialId && (row.spec ?? '') === (source.spec ?? '');
    if (choices.filter(matches).length !== 1 || lines.filter(matches).length !== 1) return;
    const index = lines.findIndex(matches);
    output[index] = {
      ...lines[index],
      quantity: source.quantity,
      ...(source.lossRate != null ? { lossRate: source.lossRate } : {}),
      ...(prices && empty(lines[index].price) && !empty(source.price) ? { price: source.price } : {}),
    };
  }
  return output;
}

/** 只补空值。已有用料按面辅料和规格精确匹配；不复制业务行主键、扩展列和计算金额。 */
export function quoteFill(draft: DocumentRow, from: DocumentRow, write: (key: string) => boolean, canSeeSpec = write('spec')) {
  const patch: DocumentRow = {};
  if (!draft.styleId || from.styleId !== draft.styleId || from.status !== 'APPROVED') return patch;
  for (const key of ['laborCost', 'otherCost', 'profitRate']) {
    if (write(key) && empty(draft[key]) && !empty(from[key])) patch[key] = from[key];
  }
  if (!canSeeSpec || !write('lines') || !from.lines?.length) return patch;
  const current = (draft.lines ?? []).filter(meaningful);
  const source = from.lines.filter((row) => row.materialId && row.materialName && (empty(row.lossRate) || write('lossRate') || Number(row.lossRate) === 0));
  if (!current.length) {
    if (!['materialId', 'quantity', 'price'].every(write)) return patch;
    const usable = source.filter((row) => !empty(row.quantity) && !empty(row.price) && (empty(row.spec) || write('spec')));
    if (usable.length)
      patch.lines = usable.map((row) => ({
        materialId: row.materialId,
        materialName: row.materialName,
        quantity: row.quantity,
        ...(write('lossRate') && !empty(row.lossRate) ? { lossRate: row.lossRate } : {}),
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
    for (const key of ['quantity', 'lossRate', 'price']) {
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
