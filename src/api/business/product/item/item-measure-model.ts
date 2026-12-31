import Decimal from 'decimal.js';
import type { DetailRow } from '/@/components/business/design/row-columns';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import { displayDecimal } from '/@/lib/decimal';
import { canReadItem, canEditItemStage, type Item } from './item-model';

export const labels = { grade: '尺寸推码', fitting: '定制量体', customer: '客户尺寸', fill: '充绒' };
export type Group = keyof typeof labels;
export const groups = Object.keys(labels) as Group[];
export const sectionKey = (group: Group) => 'tech' + group[0].toUpperCase() + group.slice(1);
const keys = {
  grade: [
    'name',
    'styleSize',
    'measureUnit',
    'measureValue',
    'stepBefore',
    'stepAfter',
    'stepOverride',
    'positiveError',
    'negativeError',
    'washValue',
    'originalValue',
    'customerValue',
    'remark',
  ],
  fitting: ['personName', 'personCode', 'departmentName', 'name', 'measureUnit', 'measureValue', 'remark'],
  customer: ['personName', 'personCode', 'departmentName', 'internalCutNo', 'matchNo', 'deptNo', 'cutNo', 'sex', 'deploy', 'name', 'sizeText', 'remark'],
  fill: ['name', 'styleSize', 'fillArea', 'fillRate', 'fillWeight', 'picture', 'remark'],
} as const;
export type Field = (typeof keys)[Group][number];
export type Line = DetailRow & Partial<Record<Field, string | null>> & { pictureFile?: UploadPreviewFile; clearFields?: Field[] };
export type Sheet = { version: number; approvedFlag?: boolean | null; rows: Line[] };
const definitions: Record<Field, { title: string; required?: boolean; max?: number; numeric?: boolean; width?: number }> = {
  name: { title: '部位', required: true, max: 120, width: 168 },
  styleSize: { title: '款码', required: true },
  measureUnit: { title: '单位', required: true, width: 120 },
  measureValue: { title: '尺寸', required: true, numeric: true },
  positiveError: { title: '正公差', numeric: true },
  negativeError: { title: '负公差（绝对值）', numeric: true, width: 188 },
  stepBefore: { title: '向前档差', numeric: true },
  stepAfter: { title: '向后档差', numeric: true },
  stepOverride: { title: '本码档差', numeric: true },
  washValue: { title: '洗后尺寸', numeric: true },
  originalValue: { title: '原始尺寸', numeric: true },
  customerValue: { title: '客户尺寸', numeric: true },
  personName: { title: '姓名', required: true, max: 80 },
  personCode: { title: '工号', max: 80 },
  departmentName: { title: '部门', max: 100 },
  internalCutNo: { title: '内部裁剪号', required: true, max: 50 },
  matchNo: { title: '配套号', max: 50 },
  deptNo: { title: '部门号', max: 50 },
  cutNo: { title: '裁剪号', max: 50 },
  sex: { title: '性别', max: 4 },
  deploy: { title: '配置', max: 50 },
  sizeText: { title: '客户尺寸原文', required: true, max: 50 },
  fillArea: { title: '版面积', required: true, numeric: true },
  fillRate: { title: '充绒系数', required: true, numeric: true },
  fillWeight: { title: '充绒量（克）', numeric: true, width: 200 },
  picture: { title: '图片', width: 120 },
  remark: { title: '备注', max: 300, width: 240 },
};
export const fields = (group: Group) =>
  keys[group].map((key) => {
    const d = definitions[key];
    return { ...d, key, dataIndex: key, title: d.title + (d.required ? ' *' : ''), width: d.width ?? 146 };
  });

// 导入校验页与工作簿保持同列序和表头。行主键、款号主键由导入器原样携带，不作为用户可编辑列。
export function importFields(group: Group, view: (key: Field) => boolean) {
  const excelLabels: Partial<Record<Field, string>> = {
    measureUnit: '尺寸单位',
    negativeError: '负公差',
    stepBefore: '前档差',
    stepAfter: '后档差',
    stepOverride: '逐码档差',
    fillArea: '面积',
    fillWeight: '充绒量（克，只读）',
  };
  const columns = fields(group).filter((c) => c.key !== 'picture' && view(c.key));
  const ordered =
    group === 'grade'
      ? [
          ...columns.filter((c) => !c.key.startsWith('step') && c.key !== 'remark'),
          ...columns.filter((c) => c.key.startsWith('step') || c.key === 'remark'),
        ]
      : columns;
  return [
    { field: 'group', title: '技术分组' },
    { field: 'version', title: '分组版本' },
    ...ordered.map((c) => ({ field: c.key, title: excelLabels[c.key] ?? definitions[c.key].title, width: c.width })),
  ];
}
type Access = Pick<
  ReturnType<typeof import('/@/store/modules/system/user').useUserStore>,
  'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'
>;
export function measureAccess(user: Access, group: Group, item?: Pick<Item, 'designFlag'>) {
  const resource = 'productItemTech' + sectionKey(group).slice(4);
  const granted = (op: string) => user.permissionsReady && user.hasPermission('product:item:' + op);
  const query = canReadItem(user, item) && granted('techQuery') && (group !== 'customer' || user.canViewField('productItem', 'measurements'));
  const view = (key: Field) =>
    query &&
    keys[group].some((field) => field === key) &&
    user.canViewField(resource, key) &&
    (key !== 'styleSize' || user.canViewField('productItem', 'sizes')) &&
    (key !== 'fillWeight' || (user.canViewField(resource, 'fillArea') && user.canViewField(resource, 'fillRate')));
  const statusVisible = query && (group === 'fitting' || user.canViewField(resource, 'approvedFlag'));
  const save = statusVisible && canEditItemStage(user, item ?? {}) && granted('update') && granted('techSave');
  const write = (key: Field, creating: boolean) =>
    save && key !== 'fillWeight' && view(key) && user.canEditField(resource + (creating ? 'Create' : ''), key);
  const review = group !== 'fitting' && statusVisible && keys[group].every(view);
  return {
    visible: keys[group].some(view),
    statusVisible,
    save,
    view,
    write,
    add: fields(group).every((c) => !c.required || write(c.key, true)),
    remove: keys[group].every((key) => key === 'fillWeight' || write(key, false)),
    approve: review && granted(group + 'Approve'),
    revoke: review && granted(group + 'Revoke'),
  };
}

export const units = [
  { value: 'cm', label: '厘米' },
  { value: 'in', label: '英寸' },
];
const cellKey = (line: Line) => JSON.stringify([line.name?.trim(), line.styleSize?.trim()]);

/** 多条来源落在同一个格子时，不擅自决定采用第一条或最后一条。 */
export function measurementSources(source: Item['measurements'], rows: Line[], codes: string[]) {
  const seen = new Set(rows.map(cellKey));
  const enabled = new Set(codes);
  const counts = new Map<string, number>();
  const candidates = (source ?? []).map((item) => {
    const line = { name: item.position?.trim(), styleSize: item.sizeCode?.trim(), measureValue: displayDecimal(item.length) };
    const key = cellKey(line);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return { key, line };
  });
  return candidates.map(({ key, line }, index) => {
    const blocked = !line.name || line.name.length > 120 ? '部位无效'
      : !line.styleSize || !enabled.has(line.styleSize) ? '无可用款码'
      : seen.has(key) ? '已有相同部位和款码'
      : counts.get(key)! > 1 ? '来源部位和款码重复'
      : !validNumber(line.measureValue, 'measureValue') ? '尺寸无效'
      : undefined;
    // 历史尺寸表不含单行 ID。不可用的重复项也需要独立显示，不参与选择。
    return { key: blocked ? 'disabled-' + index : key, line, blocked };
  });
}
/** 旧表没有单位字段，必须由用户指定。公差未分正负，不能据此推断两个独立值。 */
export function selectedMeasurements(source: ReturnType<typeof measurementSources>, measureUnit: string | undefined, keys: string[]) {
  if (!keys.length || !measureUnit || !units.some((o) => o.value === measureUnit)) return [];
  const requested = new Set(keys);
  const lines = source.filter(({ key, blocked }) => !blocked && requested.has(key)).map(({ line }) => ({ ...line, measureUnit }));
  return lines.length === keys.length ? lines : [];
}
export function duplicateSize(rows: Line[]) {
  const cells = new Set<string>();
  return rows.findIndex((row) => {
    if (!row.name?.trim() || !row.styleSize) return false;
    const key = cellKey(row);
    if (cells.has(key)) return true;
    cells.add(key);
    return false;
  });
}
/** 每个内部裁剪号按本款部位录入一次，多个款码的同一部位只提供一个选项。 */
export function customerPositions(source: Item['measurements']) {
  return [...new Set((source ?? []).map((row) => row.position?.trim()).filter((value): value is string => !!value))].map((value) => ({
    value,
    label: value,
  }));
}
export function duplicateCustomer(rows: Line[]) {
  const cells = new Set<string>();
  return rows.findIndex((row) => {
    if (!row.internalCutNo?.trim() || !row.name?.trim()) return false;
    const key = JSON.stringify([row.internalCutNo.trim(), row.name.trim()]);
    if (cells.has(key)) return true;
    cells.add(key);
    return false;
  });
}
export function sizesOf(item: Item) {
  return (item.sizes ?? []).flatMap((s) =>
    s.code && !s.disabledFlag ? [{ value: s.code, label: s.name && s.name !== s.code ? s.code + ' · ' + s.name : s.code }] : []
  );
}
const validNumber = (s: string, field: Field) =>
  (field.startsWith('step') ? /^-?\d{1,8}(\.\d{1,4})?$/ : /^\d{1,8}(\.\d{1,4})?$/).test(s) && (field !== 'measureValue' || /[1-9]/.test(s));
export function lineIssue(group: Group, row: Line, right: (key: Field) => boolean) {
  for (const key of keys[group]) {
    if (key === 'fillWeight' || !right(key)) continue;
    const d = definitions[key];
    const value = row[key]?.trim();
    if (!value) {
      if (d.required) return '请填写' + d.title;
      continue;
    }
    if (d.max && value.length > d.max) return d.title + '最多 ' + d.max + ' 个字符';
    if (key === 'measureUnit' && !units.some((o) => o.value === value)) return '请选择厘米或英寸';
    if (d.numeric && !validNumber(value, key)) {
      const rule = key === 'measureValue' ? '应大于零' : key.startsWith('step') ? '应为数字' : '不能为负数';
      return d.title + rule + '，最多 8 位整数、4 位小数';
    }
  }
}
function normalized(row: Line | undefined, key: Field) {
  const raw = row?.[key]?.trim();
  return !raw ? null : definitions[key].numeric && validNumber(raw, key) ? new Decimal(raw).toFixed() : raw;
}
export function linePatch(group: Group, row: Line, prev: Line | undefined, right: (key: Field) => boolean) {
  const patch: Line = prev ? { id: prev.id } : {};
  for (const key of keys[group]) {
    if (key === 'fillWeight' || !right(key)) continue;
    const value = normalized(row, key);
    if (normalized(prev, key) === value) continue;
    patch[key] = value;
    if (value == null) (patch.clearFields ??= []).push(key);
  }
  return patch;
}
export function compactLine(group: Group, row: Line) {
  const copy = { ...row };
  for (const key of keys[group]) {
    if (definitions[key].numeric && row[key] != null && row[key] !== '') copy[key] = displayDecimal(row[key]);
  }
  return copy;
}
// 两个 8+4 位定点数相乘，不能使用浮点或 Decimal 默认的 20 位有效数字。
const WeightDecimal = Decimal.clone({ precision: 28 });
export function weight(row: Line) {
  const area = row.fillArea?.trim(),
    rate = row.fillRate?.trim();
  if (!area || !rate || !validNumber(area, 'fillArea') || !validNumber(rate, 'fillRate')) return '';
  return new WeightDecimal(area).times(rate).toFixed();
}

// 对同一行所有长度、档差和公差一起换算。未填写或无权读取的值不能当成零。
export function convertLine(group: 'grade' | 'fitting', row: Line, unit: string, right: (key: Field) => boolean) {
  if (row.measureUnit === unit) return {};
  if (!right('measureUnit') || !units.some((u) => u.value === unit)) throw new Error('单位不可修改');
  const result: Line = { measureUnit: unit };
  if (!row.measureUnit && !row.id && !keys[group].some((key) => definitions[key].numeric && row[key])) return result;
  if (!units.some((u) => u.value === row.measureUnit)) throw new Error('原单位不明，不能换算');
  for (const key of keys[group]) {
    if (!definitions[key].numeric) continue;
    if (!right(key) && (row.id || row[key])) throw new Error('换算需要全部尺寸、档差和公差的修改权');
    const raw = row[key]?.trim();
    if (!raw) continue;
    if (!validNumber(raw, key)) throw new Error('请先修正' + definitions[key].title);
    const length = new Decimal(raw);
    const next = (unit === 'cm' ? length.times('2.54') : length.div('2.54')).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed();
    if (!validNumber(next, key)) throw new Error(definitions[key].title + '换算后超出精度范围');
    result[key] = next;
  }
  return result;
}

// 由基码向左右逐档推算，本码档差优先。只生成预览，确认前不修改已有行。
export function gradePlan(rows: Line[], bases: Line[], codes: string[], mode: 'preview' | 'apply' = 'apply') {
  const insert: Line[] = [];
  const replace: { row: Line; value: string }[] = [];
  const seen = new Set<string>();
  if (!bases.length || codes.length < 2) throw new Error('请选择基码行，款号至少需要两个启用款码');
  for (const base of bases) {
    const name = base.name?.trim(),
      unit = base.measureUnit;
    const start = codes.indexOf(base.styleSize || '');
    if (!name || !units.some((u) => u.value === unit) || start < 0 || !validNumber(base.measureValue?.trim() ?? '', 'measureValue')) {
      throw new Error('基码行需填写部位、启用款码、单位和有效尺寸');
    }
    if (seen.has(name)) throw new Error('每个部位请只选一条基码行');
    seen.add(name);
    const existing = new Map<string, Line>();
    for (const line of rows) {
      if (line.name?.trim() !== name || !line.styleSize || !codes.includes(line.styleSize)) continue;
      if (existing.has(line.styleSize)) throw new Error(name + '存在重复款码，请先核对');
      if (line.measureUnit !== unit) throw new Error(name + '的各码单位不同，请先统一单位');
      existing.set(line.styleSize, line);
    }
    for (const direction of [-1, 1]) {
      let value = new Decimal(base.measureValue!.trim());
      for (let i = start + direction; i >= 0 && i < codes.length; i += direction) {
        const line = existing.get(codes[i]);
        const step = line?.stepOverride?.trim() || (direction < 0 ? base.stepBefore : base.stepAfter)?.trim();
        if (!step || !validNumber(step, 'stepOverride'))
          throw new Error(name + '需填写有效的' + (direction < 0 ? '向前档差' : '向后档差') + '，平码请填 0');
        value = direction < 0 ? value.minus(step) : value.plus(step);
        const next = value.toFixed();
        if (!validNumber(next, 'measureValue')) throw new Error(name + '推算结果应大于零且不超过 8 位整数');
        if (!line) insert.push({ name, styleSize: codes[i], measureUnit: unit, measureValue: next });
        else if (normalized(line, 'measureValue') !== next) replace.push({ row: line, value: next });
      }
    }
  }
  if (mode === 'apply' && insert.length + rows.length > 200) throw new Error('推码后超过 200 行上限');
  return { insert, replace };
}
