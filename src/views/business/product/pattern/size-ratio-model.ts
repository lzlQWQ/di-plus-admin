import Decimal from 'decimal.js';
import type { PatternVO, RatioChange, SizeRatioDetail, SizeRatioInput, SizeRatioRow, RatioImport } from '/@/api/business/product/pattern/pattern-model';
import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
import { access } from '/@/constants/business/product/pattern/pattern-const';

export const importColumns: ExcelImportColumn<RatioImport>[] = [
  { field: 'itemCode', title: '款号编码' },
  { field: 'patternCode', title: '版号' },
  { field: 'revision', title: '版次' },
  { field: 'sizeCode', title: '本款尺码编码' },
  { field: 'coefficient', title: '尺码系数' },
  { field: 'total', title: '导入系数合计' },
];

export function ratioAccess(user: Parameters<typeof access>[1]) {
  const { view, write, can } = access('productPattern', user);
  const read =
    ['itemId', 'patternCode', 'revision', 'approved', 'ieApproved', 'sizes', 'sizeName', 'ratio',
      'sizeRatios', 'ratioItemSizeId', 'ratioCoefficient'].every(view) &&
    user.canViewField('productItem', 'sizes') &&
    user.canViewField('productItemSize', 'disabledFlag');
  const edit = read && write('sizeRatios', false) && write('ratioCoefficient', false);
  return { read, edit, upload: edit && can('importSizeRatios'), total: read && view('ratioTotal') };
}

export type RatioDraft = SizeRatioRow & { remove?: boolean };
export type RatioPatch = (group: string, current: object, before: object | undefined, output: object) => boolean;
const numeric = /^\d{1,12}(?:\.\d{1,4})?$/;
const validId = (id: unknown) => typeof id === 'string' && /^[1-9]\d*$/.test(id);
const version = (value: number) => Number.isSafeInteger(value) && value >= 0;

/** 首次打开必须是选中的版次。保存后仍按同一个版单和款号回读，拒绝版本倒退与重复键。 */
export function validateDetail(source: PatternVO | SizeRatioDetail, data: SizeRatioDetail, saved = false) {
  if (
    !data || !validId(data.id) || data.id !== source.id || !validId(data.itemId) ||
    (source.itemId != null && source.itemId !== data.itemId) ||
    (source.patternCode != null && source.patternCode !== data.patternCode) ||
    (source.revision != null && source.revision !== data.revision) ||
    !version(data.version) || !version(data.itemVersion) || !version(source.version) ||
    (saved ? data.version < source.version : data.version !== source.version) ||
    typeof data.approved !== 'boolean' || typeof data.ieApproved !== 'boolean' || !Array.isArray(data.rows)
  ) return false;
  const sizes = new Set<string>();
  const stored = new Set<string>();
  for (const row of data.rows) {
    if (!validId(row.itemSizeId) || sizes.has(row.itemSizeId) || !version(row.itemSizeVersion) ||
        typeof row.disabled !== 'boolean' || !row.sizeCode || !row.sizeName) return false;
    sizes.add(row.itemSizeId);
    if (row.id != null) {
      if (!validId(row.id) || stored.has(row.id) || typeof row.coefficient !== 'string' || !numeric.test(row.coefficient)) return false;
      stored.add(row.id);
    } else if (row.coefficient != null || row.disabled) return false;
  }
  return true;
}

type Plan = {
  dirty: boolean;
  issue?: string;
  field?: string;
  itemSizeId?: string;
  input?: SizeRatioInput;
  retained?: RatioDraft[];
  total?: string;
  removed?: number;
};

/** 使用完整草稿与真实款码键比较，筛选、排序和未输入的候选均不能造成隐式删除。 */
export function ratioPlan(source: SizeRatioDetail, draft: RatioDraft[], patch: RatioPatch, allowTotal: boolean): Plan {
  const originals = new Map(source.rows.map((row) => [row.itemSizeId, row]));
  const changes: RatioChange[] = [];
  const retained: RatioDraft[] = [];
  const mismatch = { dirty: true, issue: '尺码资料已变化，请关闭并重新打开' };
  if (originals.size !== draft.length) return mismatch;
  let removed = 0;
  let sum = new Decimal(0);
  for (const line of draft) {
    const before = originals.get(line.itemSizeId);
    if (!before || before.id !== line.id || before.itemSizeVersion !== line.itemSizeVersion || before.disabled !== line.disabled) return mismatch;
    originals.delete(line.itemSizeId);
    const { itemSizeId, itemSizeVersion } = before;
    const problem = (message: string): Plan => ({ dirty: true, itemSizeId, field: 'coefficient', issue: before.sizeCode + ' ' + message });
    if (line.remove) {
      if (!before.id) return problem('尚未登记，不能清除');
      changes.push({ itemSizeId, itemSizeVersion, remove: true });
      removed++;
      continue;
    }
    const coefficient = line.coefficient ?? '';
    const change: RatioChange = { itemSizeId, itemSizeVersion, coefficient, remove: false };
    const extra = patch('sizeRatios', line, before.id ? before : undefined, change);
    if (coefficient === '') {
      if (before.id) return problem('请填写系数，或点击清除');
      if (extra) return problem('请先填写系数，再保存动态列');
      continue;
    }
    if (!numeric.test(coefficient)) return problem('请填非负系数，整数最多十二位，小数最多四位');
    const value = new Decimal(coefficient);
    if (allowTotal) sum = sum.plus(value);
    if (extra || !before.id || !value.eq(before.coefficient!)) {
      if (before.disabled) return problem('尺码已停用，只能清除已有系数');
      changes.push(change);
      retained.push(line);
    }
  }
  if (changes.length > 1000) return { dirty: true, issue: '一次最多保存 1000 项变更' };
  const { version, itemVersion } = source;
  return {
    dirty: !!changes.length,
    input: changes.length ? { version, itemVersion, rows: changes } : undefined,
    total: allowTotal ? sum.toString() : undefined,
    retained,
    removed,
  };
}
