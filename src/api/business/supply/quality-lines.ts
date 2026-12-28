import Decimal from 'decimal.js';
import type { InspectionDraft, InspectionKind } from '/@/api/business/supply/quality-model';

export type InspectionGroup = 'rolls' | 'flaws';
export type InspectionLine = Record<string, string>;

export const requiredLineKeys = {
  rolls: ['rollNo', 'rollQuantity', 'rollRejected'],
  flaws: ['flawName', 'flawQuantity'],
};

export function lineKeys(kind: InspectionKind, group: InspectionGroup) {
  if (group === 'rolls') return kind === 'FabricQuality' ? requiredLineKeys.rolls : [];
  return [...(kind === 'FabricQuality' ? ['flawRollNo'] : []), 'flawName', 'flawPosition', 'flawPoints', 'flawQuantity', 'flawImages'];
}

export function inspectionLines(json: unknown): InspectionLine[] | undefined {
  if (!json) return [];
  if (typeof json !== 'string') return;
  try {
    const rows: unknown = JSON.parse(json);
    if (
      Array.isArray(rows) &&
      rows.every((row) => row && typeof row === 'object' && !Array.isArray(row) && Object.values(row).every((value) => typeof value === 'string'))
    )
      return rows;
  } catch {
    // 历史明细无法解析时只读，避免错误替换成空数组。
  }
}

export function replaceable(
  kind: InspectionKind,
  group: InspectionGroup,
  original: unknown,
  view: (key: string) => boolean,
  write: (key: string) => boolean
) {
  const keys = lineKeys(kind, group);
  const rows = inspectionLines(original);
  if (!keys.length || !rows || !requiredLineKeys[group].every(write)) return false;
  if (!rows.length) return true;
  return keys.every(view) && rows.every((row) => Object.entries(row).every(([key, value]) => keys.includes(key) && (!value || write(key))));
}

const Amount = Decimal.clone({ precision: 32 });
const quantity = (text?: string) => (text && /^\d{1,14}(\.\d{1,10})?$/.test(text) ? new Amount(text) : undefined);

export function linesIssue(kind: InspectionKind, draft: InspectionDraft, write: (key: string) => boolean) {
  const rolls = kind === 'FabricQuality' ? inspectionLines(draft.rolls) : [];
  const flaws = inspectionLines(draft.flaws);
  const names = new Set(rolls?.map((row) => row.rollNo?.trim()).filter(Boolean));
  if (write('rolls') && rolls?.length) {
    const key = 'rolls';
    if (draft.inspectionType === 'EXEMPT') return { key, message: '免检不登记卷匹，请先清空逐卷记录' };
    if (rolls.length > 200) return { key, message: '逐卷检验最多 200 行' };
    let checked = new Amount(0);
    let failed = new Amount(0);
    for (const [index, row] of rolls.entries()) {
      const prefix = '第 ' + (index + 1) + ' 卷';
      if (!row.rollNo?.trim() || row.rollNo.length > 64) return { key, message: prefix + '请填写卷号，最多 64 字' };
      const total = quantity(row.rollQuantity);
      const rejected = quantity(row.rollRejected);
      if (!total?.gt(0)) return { key, message: prefix + '实检量须为正数' };
      if (!rejected || rejected.gt(total)) return { key, message: prefix + '不合格数须在零和实检量之间' };
      checked = checked.plus(total);
      failed = failed.plus(rejected);
    }
    if (names.size !== rolls.length) return { key, message: '卷号重复，请核对逐卷记录' };
    const expected = quantity(draft.inspectionType === 'SAMPLE' ? draft.sampleQuantity ?? '' : draft.quantity ?? '');
    if (expected && !checked.eq(expected)) return { key, message: '各卷实检量之和须等于本次实检量 ' + expected.toFixed() };
    const rejected = quantity(draft.rejected ?? '');
    if (rejected && !failed.eq(rejected)) return { key, message: '各卷不合格数之和须等于本次不合格数 ' + rejected.toFixed() };
  }
  if (write('flaws') && flaws?.length) {
    const key = 'flaws';
    if (draft.inspectionType === 'EXEMPT') return { key, message: '免检不登记疵点，请先清空疵点记录' };
    if (flaws.length > 200) return { key, message: '疵点明细最多 200 行' };
    const images = new Set(draft.defectImages?.split(','));
    for (const [index, row] of flaws.entries()) {
      const prefix = '疵点第 ' + (index + 1) + ' 行';
      if (write('rolls') && (names.size || row.flawRollNo) && !names.has(row.flawRollNo)) return { key, message: prefix + '请重新选择所属卷号' };
      if (!row.flawName?.trim() || row.flawName.length > 64) return { key, message: prefix + '请填写名称，最多 64 字' };
      if (row.flawPosition?.length > 100) return { key, message: prefix + '位置最多 100 字' };
      if (row.flawPoints && !/^[0-4]$/.test(row.flawPoints)) return { key, message: prefix + '扣分须为 0 至 4 的整数' };
      if (!quantity(row.flawQuantity)?.gt(0)) return { key, message: prefix + '疵点数须为正数' };
      if (row.flawImages && row.flawImages.split(',').some((id) => !images.has(id)))
        return { key, message: prefix + '关联图片已移除，请重新选择或取消关联' };
    }
  }
}
