import type { DocumentRow, Line, Option } from './sample-api';
import { compareNumber } from '/@/lib/decimal';
import { completeTask, hasTaskReference } from './task-source';

export type ProductionSeed = {
  styleId: string;
  productionOrderId?: string;
  productionOrderVersion?: number;
  customerId?: string;
  dueDate?: string;
  lines?: { color?: string; size?: string }[];
};
export type SourceKind = 'quote' | 'progress' | 'capacity';

export type ScheduleTarget = 'progress' | 'capacity';
export function taskIssue(row: Line, target: ScheduleTarget) {
  if (hasTaskReference(row) && !completeTask(row)) return '排期任务或配码行不完整';
  if (!row.employeeId || !row.employeeName) return '员工缺失或不可见';
  if (target === 'progress' && (!row.nodeId || !row.nodeName)) return '节点缺失或不可见';
  if (!/^[1-9]\d{0,17}$/.test(String(row.quantity ?? ''))) return '计划件数缺失或无效';
}

/** 按勾选位置读取已经复核的真实任务和配码键，无键历史保留原手工口径。 */
export function scheduleSeed(source: DocumentRow, target: ScheduleTarget, selected: number[], canSetWorkCode = false): DocumentRow | undefined {
  if (source.status !== 'APPROVED' || !source.sourceId || !source.sourceName || !source.lines?.length || !selected.length || selected.length > 500)
    return;
  const chosen = new Set(selected);
  const tasks = new Set<string>();
  const lines: Line[] = [];
  for (const [index, row] of source.lines.entries()) {
    if (!chosen.has(index + 1)) continue;
    if (taskIssue(row, target)) return;
    const { employeeId, employeeName, quantity, nodeId, nodeName, taskCode, orderLineId, orderLineName, scheduleLineId, scheduleLineName } = row;
    if (typeof scheduleLineId === 'string') {
      if (tasks.has(scheduleLineId)) return;
      tasks.add(scheduleLineId);
    }
    lines.push({
      ...(completeTask(row) ? { orderLineId, orderLineName, scheduleLineId, scheduleLineName } : {}),
      employeeId,
      employeeName,
      quantity,
      ...(target === 'progress' ? { nodeId, nodeName } : {}),
      ...(canSetWorkCode && taskCode ? { workCode: taskCode } : {}),
    });
  }
  if (lines.length !== selected.length) return;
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

export type QuoteSelection = { headers: string[]; rows: number[] };
type QuoteCandidate = { seq: number; row: Line; target?: number; values: Line; issue?: string };
type FieldAccess = (key: string) => boolean;

// 先对整张单据建索引。不能因筛选、勾选或其中一行缺损耗修改权，把多对一误当成唯一匹配。
const materialKey = (row: Line) => JSON.stringify([row.materialId, row.spec ?? '']);
function materialIndex(rows: Line[]) {
  const index = new Map<string, number>();
  rows.forEach((row, position) => {
    const key = materialKey(row);
    index.set(key, index.has(key) ? -1 : position);
  });
  return index;
}

export function quoteChoices(draft: DocumentRow, from: DocumentRow, write: FieldAccess, view: FieldAccess) {
  const headers: { key: string; issue?: string }[] = [];
  const rows: QuoteCandidate[] = [];
  if (!draft.styleId || from.styleId !== draft.styleId || from.status !== 'APPROVED') return { headers, rows };
  const writable = (key: string) => view(key) && write(key);
  for (const key of ['laborCost', 'otherCost', 'profitRate']) {
    if (view(key) && !empty(from[key])) {
      headers.push({ key, issue: !empty(draft[key]) ? '已有值' : !write(key) ? '无修改权' : undefined });
    }
  }
  if (!writable('lines') || !view('spec') || !view('materialId') || !from.lines?.length) return { headers, rows };
  const current = draft.lines ?? [];
  const matching = current.some(meaningful);
  const sources = materialIndex(from.lines);
  const targets = materialIndex(current);
  for (const [index, row] of from.lines.entries()) {
    const values: Line = {};
    const candidate: QuoteCandidate = { seq: index + 1, row, values };
    rows.push(candidate);
    if (!row.materialId || !row.materialName) candidate.issue = '面辅料不可用';
    else if (!empty(row.lossRate) && !writable('lossRate') && compareNumber(row.lossRate, 0) !== 0) candidate.issue = '损耗率不可带入';
    else if (!matching) {
      if (!['materialId', 'quantity', 'price'].every(writable) || (!empty(row.spec) && !writable('spec'))) candidate.issue = '缺少新增用料字段权限';
      else if (empty(row.quantity) || empty(row.price)) candidate.issue = '用量或单价缺失';
      else {
        Object.assign(values, { materialId: row.materialId, materialName: row.materialName, quantity: row.quantity, price: row.price });
        if (writable('lossRate') && !empty(row.lossRate)) values.lossRate = row.lossRate;
        if (writable('spec') && !empty(row.spec)) values.spec = row.spec;
      }
    } else {
      const key = materialKey(row);
      const target = targets.get(key);
      if (sources.get(key) === -1) candidate.issue = '历史报价中物料和规格重复';
      else if (target == null) candidate.issue = '草稿无匹配用料';
      else if (target === -1) candidate.issue = '草稿中物料和规格重复';
      else {
        candidate.target = target;
        for (const key of ['quantity', 'lossRate', 'price']) {
          if (writable(key) && empty(current[target][key]) && !empty(row[key])) values[key] = row[key];
        }
        if (!Object.keys(values).length) candidate.issue = '没有可补的空值';
      }
    }
  }
  return { headers, rows };
}

/** 仅应用明示勾选。已有行只补空值，新增行不复制业务主键、扩展列和计算金额。 */
export function quoteFill(
  draft: DocumentRow,
  from: DocumentRow,
  write: FieldAccess,
  selection: QuoteSelection,
  view: FieldAccess = write
): DocumentRow {
  const { headers, rows } = quoteChoices(draft, from, write, view);
  const patch: DocumentRow = {};
  const selected = rows.filter(({ seq, issue }) => !issue && selection.rows.includes(seq));
  if (selected.length !== selection.rows.length || selected.length > 500) return patch;
  for (const key of selection.headers) {
    if (!headers.some((item) => item.key === key && !item.issue)) return {};
    patch[key] = from[key];
  }
  if (selected.length) {
    const lines = draft.lines?.some(meaningful) ? [...draft.lines] : [];
    for (const { target, values } of selected) {
      if (target == null) lines.push(values);
      else lines[target] = { ...lines[target], ...values };
    }
    patch.lines = lines;
  }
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
