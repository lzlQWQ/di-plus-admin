import type { DocumentRow, Line } from '/@/api/business/sample/sample-api';
import type { ReturnBatch, SamplePiece } from '/@/api/business/sample/loan-returns';

/** 每次还样是独立的新行。仅带入本次显示需要的字段，保留原借出行标识用于匹配。 */
export function returnDrafts(rows: Line[]): (Line & { lineId: string })[] {
  return rows.flatMap(({ id, quantity, returnedQuantity, remainingQuantity, pieceCode }) =>
    id ? [{ lineId: id, quantity, returnedQuantity, remainingQuantity, pieceCode }] : []
  );
}

/** 后端在来源或款号范围不可见时裁去单头来源或明细颜色、尺码。 */
export function visibleLoanLines(record?: DocumentRow): boolean {
  return !!record?.sourceId && !!record.lines?.length && record.lines.every((row) => !!row.id && !!row.color && !!row.size && !!row.quantity);
}

export function hasPendingPieces(rows: Line[]) {
  // 剩余数量可能被字段权限裁剪。前端只拦截明确待还的逐件行，其余由整单归还接口复核。
  return rows.some((row) => !!row.pieceCode && /^[1-9]\d*$/.test(String(row.remainingQuantity ?? '')));
}

/** 借用时仅接受来源接口提供的逐件标签。保留旧行、备注和用户已填的扩展列。 */
export function addPieces(rows: Line[], pieces: SamplePiece[]): { lines?: Line[]; error?: string } {
  if (!pieces.length) return { error: '请先选择样衣' };
  const lines = rows.filter((row) => Object.values(row).some((value) => value != null && value !== ''));
  if (lines.length + pieces.length > 500) return { error: '借用明细最多 500 行，请减少所选件数' };
  const used = new Set(lines.map((line) => line.pieceCode));
  for (const { pieceCode, color, size } of pieces) {
    if (!pieceCode || !color || !size) return { error: '逐件码、颜色或尺码不可见，请核对来源及权限' };
    if (used.has(pieceCode)) return { error: '逐件码已在借用明细中，请勿重复添加' };
    used.add(pieceCode);
    lines.push({ pieceCode, color, size, quantity: '1' });
  }
  return { lines };
}

/** 扫码仅在当前已保存借单内匹配，保留原有大小写、前导零及字符串行主键。 */
export function matchReturn(rows: Line[], scans: ReadonlyMap<string, string>, raw: string) {
  const code = raw.trim();
  if (!code) return { error: '请扫描或输入逐件码' };
  const matches = rows.filter((row) => row.pieceCode === code);
  if (matches.length !== 1 || !matches[0].id) return { error: '未能唯一匹配本借单中的样衣，请核对逐件码' };
  const lineId = matches[0].id;
  if (matches[0].remainingQuantity !== '1') return { error: '该件已归还或待还数异常，请核对借单' };
  if (scans.has(lineId)) return { error: '本次已扫描该件，请勿重复扫码' };
  return { lineId, code };
}

/** 原行标识和数量都以字符串传输，避免超过安全整数时多还或串行。 */
export function returnBatch(rows: Line[], values: Record<string, string>, scans: ReadonlyMap<string, string> = new Map()) {
  const lines: ReturnBatch['lines'] = [];
  let total = BigInt(0);
  let scanned = 0;
  for (const [index, row] of rows.entries()) {
    if (!row.id) continue;
    const quantity = values[row.id]?.trim();
    const code = scans.get(row.id);
    if (row.pieceCode || code) {
      if (quantity) return { error: `第 ${index + 1} 行须扫码归还` };
      if (!code) continue;
      if (code !== row.pieceCode || row.remainingQuantity !== '1') return { error: `第 ${index + 1} 行逐件码或数量已变化，请重新核对` };
      lines.push({ lineId: row.id, quantity: '1', pieceCode: code });
      scanned++;
      total += BigInt(1);
      continue;
    }
    if (!quantity) continue;
    if (!/^[1-9][0-9]{0,17}$/.test(quantity)) return { error: `第 ${index + 1} 行须填写正整数` };
    const remaining = String(row.remainingQuantity ?? '');
    if (!/^[1-9][0-9]{0,17}$/.test(remaining) || BigInt(quantity) > BigInt(remaining)) {
      return { error: `第 ${index + 1} 行超过待还件数` };
    }
    lines.push({ lineId: row.id, quantity });
    total += BigInt(quantity);
  }
  if (scanned !== scans.size) return { error: '扫码明细已变化，请清空后重新扫描' };
  return { lines, total: total.toString() };
}
