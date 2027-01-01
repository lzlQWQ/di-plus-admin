import { provide, type InjectionKey } from 'vue';
import type { DetailRow } from './row-columns';
import type { Values } from './page-design';

type Remember = (draft: object, revision: number, changes: Record<string, Values>) => boolean;
/** 由接受导入版本的年度原单提供，阻止嵌套页面或旧对象混入当前草稿。 */
export const sheetImportKey: InjectionKey<Remember> = Symbol('sheet-import');

/** 仅记录已确认的行键、字段编码和发布版本。业务草稿本身不存授权标记或单元格副本。 */
export function provideSheetImports(current: () => object) {
  const drafts = new WeakMap<object, { revision: number; codes: Map<string, Set<string>> }>();
  function remember(draft: object, revision: number, imported: Record<string, Values>) {
    if (current() !== draft) return false;
    const entry = drafts.get(draft) ?? { revision, codes: new Map<string, Set<string>>() };
    // 一份草稿内不可混合两套发布版本，须重新读原单后再导入。
    if (entry.revision !== revision) return false;
    for (const [id, patch] of Object.entries(imported)) {
      const fields = entry.codes.get(id) ?? new Set<string>();
      for (const code of Object.keys(patch)) fields.add(code);
      entry.codes.set(id, fields);
    }
    drafts.set(draft, entry);
    return true;
  }
  function revisionFor(draft: object, changes: DetailRow[]) {
    const entry = drafts.get(draft);
    // 仅原单实际投递的导入列还需复核。撤销导入再改单头或其他列仍属于手工修改。
    if (entry && changes.some(row => row.id != null &&
      Object.keys(row.rowExtensions ?? {}).some(code => entry.codes.get(String(row.id))?.has(code)))) return entry.revision;
  }
  provide(sheetImportKey, remember);
  return { revisionFor };
}
