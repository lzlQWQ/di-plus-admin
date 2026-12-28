import type { DocumentRow, Line } from '/@/api/business/sample/sample-api';
import type { ReturnBatch } from '/@/api/business/sample/loan-returns';

/** 后端在来源或款号范围不可见时裁去单头来源或明细颜色、尺码。 */
export function visibleLoanLines(record?: DocumentRow): boolean {
  return !!record?.sourceId && !!record.lines?.length && record.lines.every((row) => !!row.id && !!row.color && !!row.size && !!row.quantity);
}

/** 原行标识和数量都以字符串传输，避免超过安全整数时多还或串行。 */
export function returnBatch(rows: Line[], values: Record<string, string>) {
  const lines: ReturnBatch['lines'] = [];
  let total = BigInt(0);
  for (const [index, row] of rows.entries()) {
    if (!row.id) continue;
    const quantity = values[row.id]?.trim();
    if (!quantity) continue;
    if (!/^[1-9][0-9]{0,17}$/.test(quantity)) return { error: `第 ${index + 1} 行须填写正整数` };
    const remaining = String(row.remainingQuantity ?? '');
    if (!/^[1-9][0-9]{0,17}$/.test(remaining) || BigInt(quantity) > BigInt(remaining)) {
      return { error: `第 ${index + 1} 行超过待还件数` };
    }
    lines.push({ lineId: row.id, quantity });
    total += BigInt(quantity);
  }
  return { lines, total: total.toString() };
}
