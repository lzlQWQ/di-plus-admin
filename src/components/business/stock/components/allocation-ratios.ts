// 编辑态和保存结构分离。只按配货行主键记量，原单颜色、PO、批次和单价均不可在配比中改写。
export type RatioKey = { id: string; version: number };
export type RatioLine = RatioKey & {
  styleId: string; styleName: string; lotName: string; quantity: string; unit: string;
  color?: string; size?: string; po?: string; skuName?: string; salesLineName?: string; salesOrderId?: string;
};
export type RatioGroup = { boxCount: number; tail: boolean; lines: (RatioKey & { unitsPerBox: number })[] };
export type RatioDocument = RatioKey & {
  number: string; status: string; warehouseId: string; warehouseName: string; customerId: string; customerName: string;
  lines: RatioLine[]; groups: RatioGroup[];
};
export type RatioInput = RatioKey & { clear: boolean; groups: RatioGroup[] };
export type RatioDraft = { count: string | null; tail: boolean; parts: Map<string, string> };
export type RatioRow = RatioLine & { position: number; assigned: number; left: number; perBox?: string };
export type RatioPlan = { groups: RatioGroup[]; rows: RatioRow[]; boxes: number; remaining: number; issue: string; complete: boolean };
const maxUnits = 2147483647;
const maxBoxes = 100;
const maxParts = 1000;

export function ratioId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && (value.length < 19 || value <= '9223372036854775807');
}

export function ratioVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= maxUnits;
}

export function ratioInteger(value: unknown, max = maxUnits): number {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return 0;
  const result = Number(value);
  return Number.isSafeInteger(result) && result <= max ? result : 0;
}

export function ratioDraft(groups: RatioGroup[]): RatioDraft[] {
  if (!Array.isArray(groups) || groups.length > maxBoxes) throw new Error('配比组数异常');
  return groups.map((group) => {
    if (!group || !Number.isInteger(group.boxCount) || typeof group.tail !== 'boolean' ||
        !Array.isArray(group.lines) || !group.lines.length || group.lines.length > 500) throw new Error('配比组不完整');
    const parts = new Map<string, string>();
    for (const cell of group.lines) {
      if (!cell || !ratioId(cell.id) || !ratioVersion(cell.version) || parts.has(cell.id) ||
          !Number.isInteger(cell.unitsPerBox) || cell.unitsPerBox < 1) throw new Error('配比来源不完整');
      parts.set(cell.id, String(cell.unitsPerBox));
    }
    return { count: String(group.boxCount), tail: group.tail, parts };
  });
}

// 比对已保存的组序与真实原行，服务端按主键排序不视为改量。非业务展示标签不参与保存确认。
export function ratioIdentity(groups: RatioGroup[]): string {
  return JSON.stringify(groups.map(({ boxCount, tail, lines }) => [
    boxCount, tail, [...lines].sort((a, b) => a.id.localeCompare(b.id)).map((item) => [item.id, item.version, item.unitsPerBox]),
  ]));
}

export function ratioDocument(source: RatioDocument, expected: RatioKey & { status: string }): RatioDraft[] {
  if (!source || !ratioId(source.id) || source.id !== expected.id || !ratioVersion(source.version) || source.version !== expected.version ||
      source.status !== expected.status || !['DRAFT', 'APPROVED', 'POSTED', 'CLOSED', 'VOID'].includes(source.status) ||
      !ratioId(source.warehouseId) || !ratioId(source.customerId) || !source.number || !source.warehouseName || !source.customerName ||
      !Array.isArray(source.lines) || !source.lines.length || source.lines.length > 500) throw new Error('配货单已变化，请刷新');
  const keys = new Map<string, number>();
  for (const row of source.lines) {
    if (!row || !ratioId(row.id) || !ratioVersion(row.version) || keys.has(row.id) || !ratioId(row.styleId) || !row.styleName || !row.lotName ||
        (row.salesOrderId !== undefined && (!ratioId(row.salesOrderId) || !row.salesLineName))) throw new Error('配货原行不可用，请重新核对');
    if (!row.unit?.trim() || row.unit !== source.lines[0].unit || !ratioInteger(row.quantity, maxUnits * maxBoxes)) {
      throw new Error('配比仅适用于同一单位的整件配货，最多 100 箱');
    }
    keys.set(row.id, row.version);
  }
  const drafts = ratioDraft(source.groups);
  if (source.groups.some((group) => group.lines.some((cell) => keys.get(cell.id) !== cell.version))) throw new Error('配比原行版本已变化');
  const plan = ratioPlan(source.lines, drafts, 0);
  if (plan.issue || ratioIdentity(source.groups) !== ratioIdentity(plan.groups)) throw new Error('配比已变化，请重新核对');
  return drafts;
}

export function ratioPlan(lines: RatioLine[], drafts: RatioDraft[], selected: number): RatioPlan {
  // 单行至多 100 × 2147483647 件，500 行合计仍在 JS 安全整数范围。
  const rows: RatioRow[] = lines.map((row, index) => ({
    ...row, position: index + 1, left: ratioInteger(row.quantity, maxUnits * maxBoxes), assigned: 0,
    perBox: drafts[selected]?.parts.get(row.id),
  }));
  const source = new Map(rows.map((row) => [row.id, row]));
  const groups: RatioGroup[] = [];
  let boxes = 0;
  let parts = 0;
  let tail = false;
  let issue = '';
  if (rows.some((row) => !row.left || !row.unit || row.unit !== rows[0].unit) || source.size !== rows.length || rows.length > 500) {
    issue = '请核对配货原行、单位和整件数量';
  }
  for (const [index, draft] of drafts.entries()) {
    const count = ratioInteger(draft.count, maxBoxes);
    const at = '第 ' + (index + 1) + ' 组';
    if (!count) issue ||= at + '箱数须为正整数';
    if (draft.tail ? count !== 1 : tail) issue ||= '尾包每组一箱，须排在常规箱后';
    tail = draft.tail;
    boxes += count;
    if (boxes > maxBoxes) issue ||= '本次最多生成 100 箱';
    const group: RatioGroup = { boxCount: count, tail, lines: [] };
    for (const [id, value] of draft.parts) {
      const row = source.get(id);
      if (!row) {
        issue ||= at + '引用了无效原行';
        continue;
      }
      const units = ratioInteger(value);
      if (!units) {
        issue ||= at + '每箱件数须为正整数，不参与的行请留空';
        continue;
      }
      parts++;
      row.assigned += count * units;
      row.left -= count * units;
      if (row.left < 0) issue ||= '原第 ' + row.position + ' 行超过配货件数';
      group.lines.push({ id, version: row.version, unitsPerBox: units });
    }
    if (!group.lines.length) issue ||= at + '至少填写一个原行的每箱件数';
    groups.push(group);
  }
  if (parts > maxParts) issue ||= '每张配货单的非零配比最多 1000 项';
  const remaining = rows.reduce((sum, row) => sum + row.left, 0);
  return { groups, rows, boxes, remaining, issue, complete: !issue && !!groups.length && !remaining };
}

/** 自动分箱仅产生待核对的草稿。按真实款号和颜色装满箱，余件按配货行序装尾包。 */
export function generateRatios(plan: RatioPlan, rawCapacity: string | null, tailOnly: boolean): RatioDraft[] {
  const capacity = ratioInteger(rawCapacity);
  if (!capacity || plan.issue || !plan.remaining) throw new Error('请核对箱容、分组和剩余件数');
  if (!tailOnly && plan.groups.length) throw new Error('请先移除已有组，避免覆盖手工配比');
  if (plan.groups.some((group) => group.tail)) throw new Error('调整前请移除尾包');
  if (plan.remaining > capacity * (maxBoxes - plan.boxes)) throw new Error('请增大每箱件数，本次最多生成 100 箱');
  const staged: RatioGroup[] = [];
  const pending = new Map(plan.rows.map((row) => [row.id, row.left]));
  // 重复正箱合并展示，尾包逐箱保留。原行最多只在一个同色组及其余量组出现。
  function fill(rows: RatioRow[], tail: boolean) {
    let room = capacity;
    let current: RatioGroup = { boxCount: 1, tail, lines: [] };
    function close() {
      const last = staged[staged.length - 1];
      if (!tail && last && !last.tail && ratioIdentity([{ ...last, boxCount: 1 }]) === ratioIdentity([current])) last.boxCount++;
      else staged.push(current);
      for (const cell of current.lines) pending.set(cell.id, pending.get(cell.id)! - cell.unitsPerBox);
      current = { boxCount: 1, tail, lines: [] };
      room = capacity;
    }
    for (const row of rows) {
      let left = pending.get(row.id)!;
      while (left) {
        const count = Math.min(room, left);
        current.lines.push({ id: row.id, version: row.version, unitsPerBox: count });
        room -= count;
        left -= count;
        if (!room) close();
      }
    }
    // 同色不足整箱的行不扣减，留给跨色尾包按实际原行次序归并。
    if (tail && current.lines.length) close();
  }
  if (!tailOnly) {
    const colors = new Map<string, RatioRow[]>();
    for (const row of plan.rows) {
      if (!row.color?.trim()) throw new Error('单色装箱须有明确颜色，请改用手工配比');
      const key = JSON.stringify([row.styleId, row.color]);
      const rows = colors.get(key) || [];
      rows.push(row);
      colors.set(key, rows);
    }
    for (const rows of colors.values()) fill(rows, false);
  }
  fill(plan.rows, true);
  const result = ratioDraft([...plan.groups, ...staged]);
  const checked = ratioPlan(plan.rows, result, 0);
  if (!checked.complete) throw new Error(checked.issue || '分箱后仍有未配件数');
  return result;
}

export function ratioReadback(prior: RatioDocument, result: RatioDocument, expected: RatioGroup[]): RatioDraft[] {
  const drafts = ratioDocument(result, { id: prior.id, version: prior.version + 1, status: prior.status });
  const rows = (value: RatioDocument) => JSON.stringify(value.lines.map((row) => [row.id, row.version, row.styleId, row.quantity, row.unit]));
  if (result.warehouseId !== prior.warehouseId || result.customerId !== prior.customerId || result.number !== prior.number ||
      rows(result) !== rows(prior) || ratioIdentity(expected) !== ratioIdentity(result.groups)) {
    throw new Error('回读的来源或配比已变化，请刷新核对');
  }
  return drafts;
}

export function ratioDispatchReceipt(value: unknown, count: number) {
  return Array.isArray(value) && count > 0 && value.length === count && value.every(ratioId) && new Set(value).size === count;
}
