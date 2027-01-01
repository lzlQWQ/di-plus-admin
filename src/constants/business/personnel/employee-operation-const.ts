import type { EmployeeSkillLine, EmployeeSkills } from '/@/api/business/personnel/personnel-model';

export const SKILL_GROUP = 'operationSkills';
export const SKILL_LEVELS = [
  { value: 100, label: 'A+ 100' },
  { value: 88, label: 'A 88' },
  { value: 63, label: 'B 63' },
  { value: 38, label: 'C 38' },
  { value: 13, label: 'D 13' },
  { value: 0, label: 'E 0' },
];

interface UserAccess {
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, field: string) => boolean;
  canEditField: (resource: string, field: string) => boolean;
}

/** 业务员工技能与工序主档各自授权，维护须已有员工的修改权。 */
export function employeeSkillRights(user: UserAccess) {
  const can = (action: string) => user.hasPermission('personnel:employee:' + action);
  const view = (field: string) => user.canViewField('personnelEmployee', field);
  const edit = (field: string) => user.canEditField('personnelEmployee', field);
  const operation = (field: string) => user.canViewField('processOperation', field);
  const read = can('query') && can('skillQuery') && user.hasPermission('process:operation:query') &&
    operation('name') && ['name', SKILL_GROUP, 'skillOperationId', 'operationLevel'].every(view);
  const writable = read && can('update') && edit(SKILL_GROUP);
  const assign = writable && edit('skillOperationId') && edit('operationLevel');
  const active = operation('status') && operation('checkState');
  const update = writable && active && can('skillUpdate');
  return {
    read,
    add: assign && active && can('skillAdd'),
    update,
    grade: update && edit('operationLevel'),
    remove: assign && can('skillDelete'),
    export: read && can('export'),
    upload: update && can('import'),
  };
}

export const levelLabel = (value?: number) => SKILL_LEVELS.find((entry) => entry.value === value)?.label;

/** 返回前检查员工身份与行归属的一致性。主键始终按字符串处理。 */
export function skillDocument(doc: EmployeeSkills | undefined, id: string): doc is EmployeeSkills {
  if (!doc || doc.id !== id || !/^[1-9][0-9]*$/.test(id) || !doc.employeeName || !Number.isInteger(doc.version) || doc.version <= 0 ||
    !Number.isInteger(doc.revision) || doc.revision < 0 || !Array.isArray(doc.operationSkills) || doc.operationSkills.length > 1000) return false;
  const ids = new Set<string>();
  const operations = new Set<string>();
  return doc.operationSkills.every((row) => {
    if (!row || typeof row.id !== 'string' || !/^[1-9][0-9]*$/.test(row.id) || typeof row.skillOperationId !== 'string' || !/^[1-9][0-9]*$/.test(row.skillOperationId) ||
      !row.operationName || !levelLabel(row.operationLevel) || !Number.isInteger(row.version) || (row.version ?? 0) <= 0 ||
      ids.has(row.id) || operations.has(row.skillOperationId)) return false;
    ids.add(row.id);
    operations.add(row.skillOperationId);
    return true;
  });
}

/** 未保存行不接收旧行键。既有行不可换绑、跨员工或更换原版本。 */
export function skillIssue(row: EmployeeSkillLine, before: EmployeeSkillLine | undefined, all: EmployeeSkillLine[]) {
  if (!row.skillOperationId) return '请选择评定工序';
  if (!levelLabel(row.operationLevel)) return '请选择工序评定等级';
  if (all.some((item) => item !== row && item.skillOperationId === row.skillOperationId)) return '同一工序不能重复评定';
  if (before ? !before.id || row.id !== before.id || row.version !== before.version || row.skillOperationId !== before.skillOperationId
    : row.id != null || row.version != null) return '技能行已变化，请重新读取';
  return '';
}
