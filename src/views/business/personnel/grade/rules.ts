import { compareNumber, displayDecimal } from '/@/lib/decimal';
import type { PersonnelGrade, PersonnelGradeInput } from '/@/api/business/personnel/grade/grade-model';

export const resource = 'personnelGrade';
export const title = '职务等级';
export const labels = {
  code: '编码',
  name: '名称',
  enabled: '启用状态',
  salary: '最低薪资',
  complement: '编制人数',
  sortOrder: '排序号',
  remark: '备注',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export type Field = keyof typeof labels;
export const lengths = { code: 50, name: 120, remark: 500 };
export type TextField = keyof typeof lengths;
export const searchable = Object.keys(lengths) as TextField[];
export const numbers = ['salary', 'complement', 'sortOrder'] as const;
export type InputField = TextField | typeof numbers[number];
export const editable: InputField[] = ['code', 'name', ...numbers, 'remark'];
export const audit: Field[] = ['enabled', 'createBy', 'createTime', 'updateBy', 'updateTime'];
export const fields: Field[] = [...editable, ...audit];
export const required: Field[] = ['code', 'name'];

interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function access(user: Rights) {
  const can = (action: string) => user.permissionsReady && user.hasPermission('personnel:grade:query') &&
    user.hasPermission('personnel:grade:' + action);
  const view = (key: Field) => can('query') && (key !== 'salary' || can('salary')) && user.canViewField(resource, key);
  const write = (key: Field, row?: PersonnelGrade) =>
    editable.includes(key as InputField) && view(key) && can(row ? 'update' : 'add') &&
    user.canEditField(resource + (row ? '' : 'Create'), key);
  const add = () => required.every((key) => write(key));
  const permitted = (action: 'update' | 'delete' | 'availability', row?: PersonnelGrade | null) =>
    !!row?.id && Number.isSafeInteger(row.version) && row.version >= 0 && can(action) &&
    (action !== 'availability' || (view('enabled') && user.canEditField(resource, 'enabled') && typeof row.enabled === 'boolean'));
  return { can, view, write, add, permitted };
}

export function display(row: Partial<PersonnelGrade>, key: Field) {
  if (key === 'enabled') return row.enabled == null ? '—' : row.enabled ? '启用' : '停用';
  if (key === 'createBy') return row.createByName || '—';
  if (key === 'updateBy') return row.updateByName || '—';
  const value = row[key];
  if (value == null || value === '') return '—';
  return key === 'salary' ? displayDecimal(value) : String(value);
}

export function changes(draft: PersonnelGradeInput, original: PersonnelGrade | undefined, writable: (key: Field) => boolean) {
  const values: PersonnelGradeInput = {};
  for (const key of searchable) {
    if (!writable(key)) continue;
    const value = draft[key]?.trim() ?? '';
    if (value !== (original?.[key]?.trim() ?? '')) values[key] = value;
  }
  if (writable('salary')) {
    const amount = draft.salary || null;
    const before = original?.salary || null;
    const changed = amount == null || before == null ? amount !== before : compareNumber(amount, before) !== 0;
    if (changed) values.salary = amount;
  }
  for (const key of ['complement', 'sortOrder'] as const) {
    const next = draft[key] ?? null;
    if (writable(key) && next !== (original?.[key] ?? null)) values[key] = next;
  }
  return values;
}

export function validateNumbers(values: PersonnelGradeInput) {
  if (values.salary != null && !/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/.test(values.salary)) {
    return '最低薪资最多十四位整数和两位小数，不能为负';
  }
  for (const key of ['complement', 'sortOrder'] as const) {
    const value = values[key];
    if (key === 'sortOrder' && value === null) return '请填写排序号';
    if (value != null && (!Number.isSafeInteger(value) || value < 0 || value > 2147483647)) return labels[key] + '须为非负整数';
  }
  return '';
}

export function filled(value: unknown) {
  return value != null && (typeof value !== 'string' || value.trim() !== '');
}
