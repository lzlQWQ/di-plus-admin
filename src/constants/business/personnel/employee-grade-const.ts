import type { Id } from '/@/types/id';
import type { EmployeeGrades, GradeChange } from '/@/api/business/personnel/personnel-model';

interface UserAccess {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, field: string) => boolean;
  canEditField: (resource: string, field: string) => boolean;
}

/** 候选、引用列与员工关联共用等级来源权限，最低薪资单独授权。 */
export function canReferenceGrade(user: Pick<UserAccess, 'permissionsReady' | 'hasPermission' | 'canViewField'>) {
  return user.permissionsReady && user.hasPermission('personnel:grade:query') &&
    ['code', 'name', 'enabled'].every((key) => user.canViewField('personnelGrade', key));
}

/** 职务等级取档、员工关联与查看最低薪资分别授权。 */
export function employeeGradeRights(user: UserAccess) {
  const can = (action: string) => user.hasPermission('personnel:employee:' + action);
  const grade = (action: string) => user.hasPermission('personnel:grade:' + action);
  const view = (key: string) => user.canViewField('personnelEmployee', key);
  const edit = (key: string) => user.canEditField('personnelEmployee', key);
  const source = (key: string) => user.canViewField('personnelGrade', key);
  const association = ['gradeAssignments', 'gradeId', 'gradeDate'];
  const read = canReferenceGrade(user) && can('query') && can('gradeQuery') && view('name') && association.every(view);
  const writable = read && can('update') && view('hireDate') && view('leaveDate') && association.every(edit);
  return {
    read,
    assign: writable && can('gradeAssign'),
    release: writable && can('gradeRelease'),
    salary: read && grade('salary') && source('salary') && view('gradeSalary'),
    export: read && can('gradeExport'),
  };
}

const validId = (value: unknown): value is Id => typeof value === 'string' && /^[1-9][0-9]*$/.test(value);
const validVersion = (value: number) => Number.isSafeInteger(value) && value >= 0;
function validDay(value: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** 按员工版本倒序校验完整链。同日可以有多次变更，解除必须对应上一次关联。 */
export function gradeDocument(doc: EmployeeGrades | undefined, id: Id, salary: boolean, receipt?: GradeChange, assigning?: boolean) {
  if (!validId(id) || !doc || doc.id !== id || !doc.employeeName || !validVersion(doc.version) || doc.version < 1 ||
    !Array.isArray(doc.gradeAssignments)) return false;
  const entries = doc.gradeAssignments;
  const ids = new Set<Id>();
  for (const [index, row] of entries.entries()) {
    const previous = entries[index + 1];
    if (!row || !validId(row.id) || ids.has(row.id) || !validId(row.gradeId) || !validVersion(row.gradeVersion) ||
      !row.gradeCode || !row.gradeName || !validDay(row.gradeDate) || typeof row.assigned !== 'boolean' ||
      (previous && row.gradeDate < previous.gradeDate)) return false;
    if (row.gradeSalary != null && (!salary || !row.assigned || typeof row.gradeSalary !== 'string' ||
      !/^\d{1,14}(\.\d{1,2})?$/.test(row.gradeSalary))) return false;
    const same = !!previous?.assigned && previous.gradeId === row.gradeId && previous.gradeVersion === row.gradeVersion;
    if (row.assigned ? same : !same) return false;
    ids.add(row.id);
  }
  const latest = entries[0];
  return !receipt || (receipt.employeeId === id && doc.version === receipt.version + 1 && !!latest &&
    latest.assigned === assigning && latest.gradeId === receipt.gradeId && latest.gradeVersion === receipt.gradeVersion &&
    latest.gradeDate === receipt.gradeDate);
}

export function gradeIssue(doc: EmployeeGrades, body: GradeChange, assigning: boolean, today: string) {
  const last = doc.gradeAssignments[0];
  if (body.employeeId !== doc.id || body.version !== doc.version || !validId(body.gradeId) || !validVersion(body.gradeVersion)) {
    return '请重新核对员工和职务等级';
  }
  if (!validDay(body.gradeDate) || body.gradeDate > today || (last && body.gradeDate < last.gradeDate)) {
    return '请填写不晚于今天且不早于上一条变更的生效日期';
  }
  const same = !!last?.assigned && last.gradeId === body.gradeId && last.gradeVersion === body.gradeVersion;
  if (assigning && same) return '职务等级和档案版本均未变化';
  if (!assigning && !same) return '请重新读取当前关联';
  return '';
}
