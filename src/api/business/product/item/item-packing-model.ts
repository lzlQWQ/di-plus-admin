import { canReadItem, canEditItemStage, type Item } from './item-model';
import type { DetailRow } from '/@/components/business/design/row-columns';
import { displayDecimal } from '/@/lib/decimal';

const dimensions = ['boxLength', 'boxWidth', 'boxHeight'] as const;
const required = ['schemeName', 'name', 'pieces', ...dimensions] as const;
const weights = ['netWeight', 'boxWeight'] as const;
const editable = [...required, 'styleSize', ...weights, 'remark'] as const;
type EditableKey = (typeof editable)[number];
export type BoxKey = EditableKey | 'volume';
export type BoxRow = DetailRow & Partial<Record<Exclude<BoxKey, 'pieces'>, string | null>> & { pieces?: string | number | null };
export type BoxPatch = Omit<BoxRow, 'pieces' | 'volume'> & { pieces?: number | null; clearFields?: EditableKey[] };
export type BoxSheet = { version: number; rows: BoxRow[]; approvedFlag?: boolean | null };

const fields: Record<BoxKey, [string, number, number?]> = {
  schemeName: ['包装模板', 185, 120],
  name: ['箱型', 150, 120],
  styleSize: ['适用款码', 156],
  pieces: ['每箱件数', 116, 6],
  boxLength: ['长 (cm)', 120, 10],
  boxWidth: ['宽 (cm)', 120, 10],
  boxHeight: ['高 (cm)', 120, 10],
  volume: ['体积 (m³)', 180],
  boxWeight: ['空箱重 (kg)', 155, 13],
  netWeight: ['净重 (kg)', 155, 13],
  remark: ['备注', 240, 300],
};
const keys = Object.keys(fields) as BoxKey[];
export const boxColumns = keys.map((key) => {
  const [title, width, maxlength] = fields[key];
  return {
    key,
    dataIndex: key,
    title: title + (required.some((k) => k === key) ? ' *' : ''),
    width,
    maxlength,
    decimal: [...dimensions, ...weights].some((k) => k === key),
  };
});

type Access = Pick<
  ReturnType<typeof import('/@/store/modules/system/user').useUserStore>,
  'permissionsReady' | 'hasPermission' | 'canEditField' | 'canViewField'
>;
export function boxRights(user: Access, item?: Pick<Item, 'designFlag'>) {
  const resource = 'productItemTechBox';
  const permit = (suffix: string) => user.hasPermission('product:item:' + suffix);
  const query = canReadItem(user, item) && permit('techQuery');
  const statusVisible = query && user.canViewField(resource, 'approvedFlag');
  const save = statusVisible && canEditItemStage(user, item ?? {}) && permit('update') && permit('techSave');
  const view = (key: BoxKey) =>
    query &&
    user.canViewField(resource, key) &&
    (key !== 'styleSize' || user.canViewField('productItem', 'sizes')) &&
    (key !== 'volume' || dimensions.every((k) => user.canViewField(resource, k)));
  const write = (key: BoxKey, adding: boolean) =>
    key !== 'volume' && save && view(key) && user.canEditField(resource + (adding ? 'Create' : ''), key);
  const reviewable = statusVisible && editable.every(view);
  const add = required.every((k) => write(k, true));
  return {
    view,
    write,
    save,
    statusVisible,
    visible: keys.some(view),
    add,
    remove: editable.every((k) => write(k, false)),
    copy: add && write('styleSize', true) && permit('boxCopy'),
    fromOther:
      add && write('styleSize', true) && permit('boxCopy') && ['name', 'code', 'disabledFlag'].every((k) => user.canViewField('productItem', k)),
    approve: reviewable && permit('boxApprove'),
    revoke: reviewable && permit('boxRevoke'),
  };
}

const dimensionPattern = /^\d{1,6}(?:\.\d{1,3})?$/;
const text = (value: unknown) => String(value ?? '').trim();
// 将 cm 放大为千分之一厘米再相乘。换算为 m³ 后精确到 15 位小数。
export function boxVolume(row: BoxRow) {
  let product = BigInt(1);
  for (const key of dimensions) {
    const value = text(row[key]);
    if (!dimensionPattern.test(value) || !/[1-9]/.test(value)) return '';
    const [whole, fraction = ''] = value.split('.');
    product *= BigInt(whole + fraction.padEnd(3, '0'));
  }
  const digits = product.toString().padStart(16, '0');
  return displayDecimal(digits.slice(0, -15) + '.' + digits.slice(-15));
}
export function normalizeBox(row: BoxRow) {
  const result = { ...row };
  for (const key of [...dimensions, ...weights, 'volume'] as const)
    if (result[key] != null && result[key] !== '') result[key] = displayDecimal(result[key]);
  return result;
}
export function boxIssue(row: BoxRow, write: (key: BoxKey) => boolean) {
  for (const key of editable) {
    if (!write(key)) continue;
    const value = text(row[key]);
    if (!value) {
      if (required.some((k) => k === key)) return '请填写' + fields[key][0];
      continue;
    }
    if (key === 'pieces' && (!/^\d{1,6}$/.test(value) || Number(value) < 1)) return '每箱件数应为 1 至 999999 的整数';
    if (dimensions.some((k) => k === key) && (!dimensionPattern.test(value) || !/[1-9]/.test(value)))
      return fields[key][0] + ' 应大于 0，最多 6 位整数、3 位小数';
    if (weights.some((k) => k === key) && !/^\d{1,8}(?:\.\d{1,4})?$/.test(value)) return fields[key][0] + ' 应为非负数，最多 8 位整数、4 位小数';
    const limit = fields[key][2];
    if (limit && value.length > limit) return fields[key][0] + '最多 ' + limit + ' 个字符';
  }
}
export function boxConflict(rows: BoxRow[]) {
  const groups = new Map<string, Map<string, number>>();
  for (const [index, row] of rows.entries()) {
    const group = JSON.stringify([text(row.schemeName), text(row.name)]);
    const size = text(row.styleSize);
    const previous = groups.get(group) ?? new Map<string, number>();
    const duplicate = previous.get(size);
    const conflict = duplicate ?? (size ? previous.get('') : previous.values().next().value);
    if (conflict !== undefined)
      return {
        index,
        message:
          '第 ' +
          (index + 1) +
          ' 行与第 ' +
          (conflict + 1) +
          ' 行' +
          (duplicate !== undefined ? '模板、箱型和款码重复' : '同一模板箱型不能混用全码和指定款码'),
      };
    previous.set(size, index);
    groups.set(group, previous);
  }
}
export function boxPatch(row: BoxRow, before: BoxRow | undefined, write: (key: BoxKey) => boolean): BoxPatch {
  const patch: BoxPatch = before ? { id: before.id } : {};
  for (const key of editable) {
    if (!write(key)) continue;
    const value = text(row[key]);
    if (value === text(before?.[key])) continue;
    if (key === 'pieces') patch.pieces = value ? Number(value) : null;
    else patch[key] = value || null;
    if (!value) (patch.clearFields ??= []).push(key);
  }
  return patch;
}
export function boxTemplates(rows: BoxRow[]) {
  return [...new Set(rows.map((row) => text(row.schemeName)).filter(Boolean))].map((value) => ({ value, label: value }));
}
export function copyTemplate(source: BoxRow[], template: string, target: string, write: (key: BoxKey) => boolean, sizes: Set<string>) {
  const copies: BoxRow[] = [];
  const invalid = new Set<string>();
  for (const row of source) {
    if (text(row.schemeName) !== template) continue;
    const size = text(row.styleSize);
    if (size && (!sizes.has(size) || !write('styleSize'))) invalid.add(size);
    const copy: BoxRow = {};
    for (const key of editable) {
      if (!write(key)) continue;
      if (key === 'schemeName') copy.schemeName = text(target);
      else if (key === 'pieces') copy.pieces = row.pieces;
      else copy[key] = row[key];
    }
    copies.push(copy);
  }
  return { copies, invalid: [...invalid] };
}
export function boxMatrix(rows: BoxRow[]) {
  const sizes = [...new Set(rows.map((row) => text(row.styleSize)))];
  const columns = [
    { key: 'schemeName', dataIndex: 'schemeName', title: '包装模板', width: 185 },
    { key: 'name', dataIndex: 'name', title: '箱型', width: 150 },
    // 下标取决于当前款号，不能把这张单的尺码偏好应用到另一款的同一位置。
    ...sizes.map((size, index) => ({ key: 'size' + index, dataIndex: 'size' + index, title: size || '全码', width: 120, configurable: false })),
  ];
  const groups = new Map<string, Record<string, string>>();
  for (const row of rows) {
    const schemeName = text(row.schemeName),
      name = text(row.name);
    const key = JSON.stringify([schemeName, name]);
    const group: Record<string, string> = groups.get(key) ?? { schemeName, name, key };
    const field = 'size' + sizes.indexOf(text(row.styleSize));
    group[field] = group[field] === undefined ? text(row.pieces) || '—' : '重复，请检查';
    groups.set(key, group);
  }
  return { columns, rows: [...groups.values()] };
}
