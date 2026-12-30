import type { Draft } from '/@/api/business/product/item/item-model';
import type { ProductSizePartMatrixVO } from '/@/api/business/product/size-part/size-part-model';
import type { ProductCraftVO } from '/@/api/business/product/craft/craft-model';
import type { Id } from '/@/types/id';
import { displayDecimal } from '/@/lib/decimal';

export type Suggestion = { position: string; instruction?: string; length?: string; sizeCode?: string; remark?: string };
// 浏览与已选清单共享候选行。来源键只用来展示档案，不进入追加到本款的尺寸或工艺快照。
export type SuggestionOrigins = WeakMap<Suggestion, { recordId: Id; sizeId?: Id }>;
export function missingSizes(draft: Draft, matrix: ProductSizePartMatrixVO, method: boolean, origins?: SuggestionOrigins) {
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
        const suggestion = { position, sizeCode: size.code, length, remark: note && note.length <= 500 ? note : undefined };
        origins?.set(suggestion, { recordId: row.id, sizeId: cell.sizeId });
        result.push(suggestion);
      }
    }
  }
  return result;
}

export function missingCrafts(draft: Draft, sources: ProductCraftVO[], origins?: SuggestionOrigins) {
  const result: Suggestion[] = [];
  const used = new Set(draft.crafts.map((row) => JSON.stringify([row.position?.trim(), row.instruction?.trim()])));
  for (const row of sources) {
    const position = row.name?.trim(),
      instruction = row.description?.trim();
    if (!position || !instruction || position.length > 100 || instruction.length > 2000) continue;
    const key = JSON.stringify([position, instruction]);
    if (used.has(key)) continue;
    used.add(key);
    const suggestion = { position, instruction };
    origins?.set(suggestion, { recordId: row.id });
    result.push(suggestion);
  }
  return result;
}
