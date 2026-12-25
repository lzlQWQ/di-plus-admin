import type { Draft } from '/@/api/business/product/item/item-model';
import type { ProductSizePartMatrixVO } from '/@/api/business/product/size-part/size-part-model';
import type { ProductCraftVO } from '/@/api/business/product/craft/craft-model';
import { displayDecimal } from '/@/lib/decimal';

export type Suggestion = { position: string; instruction?: string; length?: string; sizeCode?: string; remark?: string };
export function missingSizes(draft: Draft, matrix: ProductSizePartMatrixVO, method: boolean) {
  const result: Suggestion[] = [];
  const group = matrix.category.sizeGroupId;
  if (!group || group !== draft.sizeGroupId) return result;
  const allowed = new Set(matrix.sizes.map((s) => s.sizeId));
  const used = new Set(draft.measurements.map((row) => row.position?.trim() + '/' + row.sizeCode));
  for (const row of matrix.rows) {
    const position = row.name?.trim();
    if (!position || position.length > 100 || row.status !== 1 || !/^(cm|厘米|公分)$/i.test(row.unit?.trim() || '')) continue;
    for (const cell of row.sizeValues ?? []) {
      if (!allowed.has(cell.sizeId) || !cell.sizeValue) continue;
      const length = displayDecimal(cell.sizeValue);
      if (!/^\d{1,8}(\.\d{1,4})?$/.test(length) || !/[1-9]/.test(length)) continue;
      for (const size of draft.sizes) {
        if (size.disabledFlag || !size.code || size.sizeId !== cell.sizeId) continue;
        const key = position + '/' + size.code;
        if (used.has(key)) continue;
        used.add(key);
        const note = method ? row.measureMethod?.trim() : undefined;
        result.push({ position, sizeCode: size.code, length, remark: note && note.length <= 500 ? note : undefined });
      }
    }
  }
  return result;
}

export function missingCrafts(draft: Draft, sources: ProductCraftVO[]) {
  const result: Suggestion[] = [];
  const used = new Set(draft.crafts.map((row) => JSON.stringify([row.position?.trim(), row.instruction?.trim()])));
  for (const row of sources) {
    const position = row.name?.trim(),
      instruction = row.description?.trim();
    if (!position || !instruction || position.length > 100 || instruction.length > 2000) continue;
    const key = JSON.stringify([position, instruction]);
    if (used.has(key)) continue;
    used.add(key);
    result.push({ position, instruction });
  }
  return result;
}
